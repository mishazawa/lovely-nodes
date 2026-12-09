// Statements: declarations, blocks, if/else, for, foreach, while, do-while, break,
// continue, return (in the snippet body: this element is done; in a function:
// check-function.ts), function and struct definitions. Blocks and the
// branches and bodies of if and loops each open a scope; a `for` initializer's
// declarations are scoped to the loop. A declaration's initializer is checked
// before its name is declared, so `int a = a + 1;` in an inner block reads the
// outer `a`.
import type { AttributeDeclaration, Declaration, Declarator, Expression, Statement, TypeSpec } from "./ast.js";
import { BINDING_IN_FUNCTION, declareBinding } from "./check-binding.js";
import { constantValue, zeroValue } from "./check-constant.js";
import { checkCondition, convertForAssignment, owned } from "./check-convert.js";
import { checkExpression } from "./check-expression.js";
import { checkForeach } from "./check-foreach.js";
import { checkFunctionDefinition, checkFunctionReturn } from "./check-function.js";
import { checkStructDefinition } from "./check-struct.js";
import { resolveTypeSpec } from "./check-type-spec.js";
import { declareLocal, inScope, reportError, type CheckState } from "./check-state.js";
import type { TDeclarator, TExpr, TStatement } from "./typed.js";
import { ERROR, arrayOf, isArrayElementType, isError, typeFromName, typeName, type Type } from "./types.js";

const EMPTY: TStatement = { type: "empty" };

export function checkStatements(state: CheckState, statements: readonly Statement[]): TStatement[] {
  return statements.map((statement) => checkStatement(state, statement));
}

export function checkStatement(state: CheckState, s: Statement): TStatement {
  switch (s.type) {
    case "Block":
      return { type: "block", body: inScope(state, () => checkStatements(state, s.body)) };
    case "ExpressionStatement":
      return { type: "expression", expression: checkExpression(state, s.expression) };
    case "EmptyStatement":
      return EMPTY;
    case "Declaration":
      return checkDeclaration(state, s);
    case "If":
      return {
        type: "if",
        test: checkTest(state, s.test),
        consequent: scoped(state, s.consequent),
        alternate: s.alternate === null ? null : scoped(state, s.alternate),
      };
    case "For":
      return inScope(state, () => {
        const init: TStatement | null =
          s.init === null
            ? null
            : s.init.type === "Declaration"
              ? checkDeclaration(state, s.init)
              : { type: "expression", expression: checkExpression(state, s.init) };
        const test = s.test === null ? null : checkTest(state, s.test);
        const update = s.update === null ? null : checkExpression(state, s.update);
        return { type: "for", init, test, update, body: loopBody(state, s.body) };
      });
    case "While":
      return { type: "while", test: checkTest(state, s.test), body: loopBody(state, s.body) };
    case "DoWhile": {
      const body = loopBody(state, s.body);
      return { type: "doWhile", body, test: checkTest(state, s.test) };
    }
    case "Break":
    case "Continue":
      if (state.loopDepth === 0) reportError(state, `'${s.type === "Break" ? "break" : "continue"}' outside a loop`, s.range);
      return { type: s.type === "Break" ? "break" : "continue" };
    case "Return":
      if (state.functionStack.length > 0) return checkFunctionReturn(state, s);
      if (s.value !== null) {
        checkExpression(state, s.value);
        reportError(state, "a snippet cannot return a value; use 'return;' to stop this element", s.range);
      }
      return { type: "exit" };
    case "AttributeDeclaration":
      if (state.functionStack.length > 0) {
        reportError(state, BINDING_IN_FUNCTION, s.range);
        return EMPTY;
      }
      checkAttributeDeclaration(state, s);
      return EMPTY;
    case "Foreach":
      return checkForeach(state, s, loopBody);
    case "FunctionDefinition":
      checkFunctionDefinition(state, s, checkStatements);
      return EMPTY;
    case "StructDefinition":
      checkStructDefinition(state, s, checkStatements);
      return EMPTY;
  }
}

function checkTest(state: CheckState, test: Expression): TExpr {
  return checkCondition(state, checkExpression(state, test), test.range);
}

function scoped(state: CheckState, s: Statement): TStatement {
  return inScope(state, () => checkStatement(state, s));
}

export function loopBody(state: CheckState, s: Statement): TStatement {
  state.loopDepth++;
  try {
    return scoped(state, s);
  } finally {
    state.loopDepth--;
  }
}

/** The type a declaration's base names (`float`, `int[]`, `dict`, a struct), or undefined after a reported problem. */
function declaredBase(state: CheckState, spec: TypeSpec): Type | undefined {
  return resolveTypeSpec(state, spec);
}

/** The type of one declarator: the base, or an array of it for `name[]` (the size in `[n]` is ignored, as by vcc). */
export function declaratorType(state: CheckState, base: Type | undefined, declarator: Declarator): Type | undefined {
  if (base === undefined || !declarator.isArray) return base;
  if (base.type === "array") {
    reportError(state, "arrays of arrays are not supported", declarator.range);
    return undefined;
  }
  if (!isArrayElementType(base)) {
    reportError(state, `arrays of ${typeName(base)} are not supported`, declarator.range);
    return undefined;
  }
  return arrayOf(base);
}

export function checkDeclaration(state: CheckState, d: Declaration): TStatement {
  const base = declaredBase(state, d.baseType);
  const declarators: TDeclarator[] = [];
  for (const declarator of d.declarators) {
    const t = declaratorType(state, base, declarator);
    let init: TExpr = { type: "default", valueType: t ?? ERROR };
    if (declarator.init !== null) {
      const value = checkExpression(state, declarator.init, t);
      if (t !== undefined) init = owned(convertForAssignment(state, value, t, declarator.init.range));
    } else if (d.isConst) {
      reportError(state, `const '${declarator.name}' needs a value`, declarator.range);
    }
    const local = declareLocal(state, declarator.name, t ?? ERROR, d.isConst, declarator.nameRange);
    declarators.push({ name: local.jsName, init });
  }
  return { type: "declare", isConst: d.isConst, declarators };
}

/**
 * `float @mass = 1, @size;`: the type of each binding, and the default the run
 * creates the attribute with if it is missing. The value must be a constant;
 * without one the default is the type's zero.
 */
function checkAttributeDeclaration(state: CheckState, d: AttributeDeclaration): void {
  const spec = d.valueType;
  const t = spec.isArray ? undefined : typeFromName(spec.name);
  if (t === undefined || t.type === "void" || t.type === "dict") {
    reportError(state, spec.isArray ? "array attributes are not supported yet" : `cannot declare an attribute of type '${spec.name}'`, spec.range);
    return;
  }
  for (const declarator of d.declarators) {
    let value = zeroValue(t);
    if (declarator.init !== null) {
      const init = convertForAssignment(state, checkExpression(state, declarator.init, t), t, declarator.init.range);
      if (isError(init.valueType)) continue;
      const constant = constantValue(init);
      if (constant === undefined) {
        reportError(state, "an attribute declaration's value must be a constant", declarator.init.range);
        continue;
      }
      value = constant;
    }
    declareBinding(state, declarator.binding, t, value);
  }
}
