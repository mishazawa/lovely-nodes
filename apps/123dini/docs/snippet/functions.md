# Snippet functions

Every function a snippet can call, by family. Generated from the function tables (`src/snippet/functions-library.ts`) by `src/snippet/functions-reference.test.ts`; do not edit by hand.

*Expressions* says whether a function can also be called in a parm expression (no geometry to read or change, no argument changed in place). An argument marked `&` must be a writable place (ADR 0005). The `ch` family (`ch`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs`) is not in the tables: the checker handles it, since its argument must be a constant parm name.

## core

`src/snippet/functions-core.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `float` | `float float(float)`<br>`float float(int)`<br>`float float(string)` | yes |
| `int` | `int int(int)`<br>`int int(float)`<br>`int int(string)` | yes |
| `len` | `int len(string)`<br>`int len(vector2)`<br>`int len(vector)`<br>`int len(vector4)`<br>`int len(matrix2)`<br>`int len(matrix3)`<br>`int len(matrix)`<br>`int len(int[])`<br>`int len(float[])`<br>`int len(vector2[])`<br>`int len(vector[])`<br>`int len(vector4[])`<br>`int len(matrix2[])`<br>`int len(matrix3[])`<br>`int len(matrix[])`<br>`int len(string[])`<br>`int len(dict[])`<br>`int len(dict)` | yes |
| `matrix` | `matrix matrix(float)`<br>`matrix matrix(float, float, float, float, float, float, float, float, float, float, float, float, float, float, float, float)`<br>`matrix matrix(matrix2)`<br>`matrix matrix(matrix3)`<br>`matrix matrix(matrix)` | yes |
| `matrix2` | `matrix2 matrix2(float)`<br>`matrix2 matrix2(float, float, float, float)`<br>`matrix2 matrix2(matrix2)`<br>`matrix2 matrix2(matrix3)`<br>`matrix2 matrix2(matrix)` | yes |
| `matrix3` | `matrix3 matrix3(float)`<br>`matrix3 matrix3(float, float, float, float, float, float, float, float, float)`<br>`matrix3 matrix3(matrix2)`<br>`matrix3 matrix3(matrix3)`<br>`matrix3 matrix3(matrix)` | yes |
| `printf` | `void printf(string, ...)` | yes |
| `set` | `vector2 set(float, float)`<br>`vector set(float, float, float)`<br>`vector4 set(float, float, float, float)`<br>`matrix2 set(float, float, float, float)`<br>`matrix3 set(float, float, float, float, float, float, float, float, float)`<br>`matrix set(float, float, float, float, float, float, float, float, float, float, float, float, float, float, float, float)`<br>`float[] set(vector2)`<br>`vector2 set(float[])`<br>`float[] set(vector)`<br>`vector set(float[])`<br>`float[] set(vector4)`<br>`vector4 set(float[])`<br>`float[] set(matrix2)`<br>`matrix2 set(float[])`<br>`float[] set(matrix3)`<br>`matrix3 set(float[])`<br>`float[] set(matrix)`<br>`matrix set(float[])`<br>`vector2[] set(matrix2)`<br>`matrix2 set(vector2[])`<br>`vector[] set(matrix3)`<br>`matrix3 set(vector[])`<br>`vector4[] set(matrix)`<br>`matrix set(vector4[])` | yes |
| `string` | `string string(string)`<br>`string string(int)`<br>`string string(float)`<br>`string string(vector2)`<br>`string string(vector)`<br>`string string(vector4)`<br>`string string(matrix2)`<br>`string string(matrix3)`<br>`string string(matrix)` | yes |
| `vector` | `vector vector(float)`<br>`vector vector(float, float, float)`<br>`vector vector(vector2)`<br>`vector vector(vector)`<br>`vector vector(vector4)` | yes |
| `vector2` | `vector2 vector2(float)`<br>`vector2 vector2(float, float)`<br>`vector2 vector2(vector2)`<br>`vector2 vector2(vector)`<br>`vector2 vector2(vector4)` | yes |
| `vector4` | `vector4 vector4(float)`<br>`vector4 vector4(float, float, float, float)`<br>`vector4 vector4(vector2)`<br>`vector4 vector4(vector)`<br>`vector4 vector4(vector4)` | yes |

## math

`src/snippet/functions-math.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `abs` | `int abs(int)`<br>`float abs(float)`<br>`vector2 abs(vector2)`<br>`vector abs(vector)`<br>`vector4 abs(vector4)` | yes |
| `acos` | `float acos(float)`<br>`vector2 acos(vector2)`<br>`vector acos(vector)`<br>`vector4 acos(vector4)` | yes |
| `asin` | `float asin(float)`<br>`vector2 asin(vector2)`<br>`vector asin(vector)`<br>`vector4 asin(vector4)` | yes |
| `atan` | `float atan(float)`<br>`vector2 atan(vector2)`<br>`vector atan(vector)`<br>`vector4 atan(vector4)`<br>`float atan(float, float)`<br>`vector2 atan(vector2, vector2)`<br>`vector atan(vector, vector)`<br>`vector4 atan(vector4, vector4)` | yes |
| `atan2` | `float atan2(float, float)`<br>`vector2 atan2(vector2, vector2)`<br>`vector atan2(vector, vector)`<br>`vector4 atan2(vector4, vector4)` | yes |
| `cbrt` | `float cbrt(float)`<br>`vector2 cbrt(vector2)`<br>`vector cbrt(vector)`<br>`vector4 cbrt(vector4)` | yes |
| `ceil` | `float ceil(float)`<br>`vector2 ceil(vector2)`<br>`vector ceil(vector)`<br>`vector4 ceil(vector4)` | yes |
| `clamp` | `int clamp(int, int, int)`<br>`float clamp(float, float, float)`<br>`vector2 clamp(vector2, vector2, vector2)`<br>`vector clamp(vector, vector, vector)`<br>`vector4 clamp(vector4, vector4, vector4)`<br>`vector2 clamp(vector2, float, float)`<br>`vector clamp(vector, float, float)`<br>`vector4 clamp(vector4, float, float)` | yes |
| `cos` | `float cos(float)`<br>`vector2 cos(vector2)`<br>`vector cos(vector)`<br>`vector4 cos(vector4)` | yes |
| `cosh` | `float cosh(float)`<br>`vector2 cosh(vector2)`<br>`vector cosh(vector)`<br>`vector4 cosh(vector4)` | yes |
| `degrees` | `float degrees(float)`<br>`vector2 degrees(vector2)`<br>`vector degrees(vector)`<br>`vector4 degrees(vector4)` | yes |
| `efit` | `float efit(float, float, float, float, float)`<br>`vector2 efit(vector2, vector2, vector2, vector2, vector2)`<br>`vector efit(vector, vector, vector, vector, vector)`<br>`vector4 efit(vector4, vector4, vector4, vector4, vector4)` | yes |
| `exp` | `float exp(float)`<br>`vector2 exp(vector2)`<br>`vector exp(vector)`<br>`vector4 exp(vector4)` | yes |
| `fit` | `float fit(float, float, float, float, float)`<br>`vector2 fit(vector2, vector2, vector2, vector2, vector2)`<br>`vector fit(vector, vector, vector, vector, vector)`<br>`vector4 fit(vector4, vector4, vector4, vector4, vector4)` | yes |
| `fit01` | `float fit01(float, float, float)`<br>`vector2 fit01(vector2, vector2, vector2)`<br>`vector fit01(vector, vector, vector)`<br>`vector4 fit01(vector4, vector4, vector4)` | yes |
| `fit10` | `float fit10(float, float, float)`<br>`vector2 fit10(vector2, vector2, vector2)`<br>`vector fit10(vector, vector, vector)`<br>`vector4 fit10(vector4, vector4, vector4)` | yes |
| `fit11` | `float fit11(float, float, float)`<br>`vector2 fit11(vector2, vector2, vector2)`<br>`vector fit11(vector, vector, vector)`<br>`vector4 fit11(vector4, vector4, vector4)` | yes |
| `floor` | `float floor(float)`<br>`vector2 floor(vector2)`<br>`vector floor(vector)`<br>`vector4 floor(vector4)` | yes |
| `frac` | `float frac(float)`<br>`vector2 frac(vector2)`<br>`vector frac(vector)`<br>`vector4 frac(vector4)` | yes |
| `isfinite` | `int isfinite(float)` | yes |
| `isnan` | `int isnan(float)` | yes |
| `lerp` | `float lerp(float, float, float)`<br>`vector2 lerp(vector2, vector2, vector2)`<br>`vector lerp(vector, vector, vector)`<br>`vector4 lerp(vector4, vector4, vector4)`<br>`vector2 lerp(vector2, vector2, float)`<br>`vector lerp(vector, vector, float)`<br>`vector4 lerp(vector4, vector4, float)` | yes |
| `log` | `float log(float)`<br>`vector2 log(vector2)`<br>`vector log(vector)`<br>`vector4 log(vector4)` | yes |
| `log10` | `float log10(float)`<br>`vector2 log10(vector2)`<br>`vector log10(vector)`<br>`vector4 log10(vector4)` | yes |
| `max` | `int max(int, int)`<br>`float max(float, float)`<br>`vector2 max(vector2, vector2)`<br>`vector max(vector, vector)`<br>`vector4 max(vector4, vector4)`<br>`int max(int, int, int)`<br>`float max(float, float, float)`<br>`vector2 max(vector2, vector2, vector2)`<br>`vector max(vector, vector, vector)`<br>`vector4 max(vector4, vector4, vector4)`<br>`int max(int, int, int, int)`<br>`float max(float, float, float, float)`<br>`vector2 max(vector2, vector2, vector2, vector2)`<br>`vector max(vector, vector, vector, vector)`<br>`vector4 max(vector4, vector4, vector4, vector4)`<br>`int max(int, int, int, int, int)`<br>`float max(float, float, float, float, float)`<br>`vector2 max(vector2, vector2, vector2, vector2, vector2)`<br>`vector max(vector, vector, vector, vector, vector)`<br>`vector4 max(vector4, vector4, vector4, vector4, vector4)`<br>`int max(int, int, int, int, int, int)`<br>`float max(float, float, float, float, float, float)`<br>`vector2 max(vector2, vector2, vector2, vector2, vector2, vector2)`<br>`vector max(vector, vector, vector, vector, vector, vector)`<br>`vector4 max(vector4, vector4, vector4, vector4, vector4, vector4)`<br>`int max(int, int, int, int, int, int, int)`<br>`float max(float, float, float, float, float, float, float)`<br>`vector2 max(vector2, vector2, vector2, vector2, vector2, vector2, vector2)`<br>`vector max(vector, vector, vector, vector, vector, vector, vector)`<br>`vector4 max(vector4, vector4, vector4, vector4, vector4, vector4, vector4)`<br>`int max(int, int, int, int, int, int, int, int)`<br>`float max(float, float, float, float, float, float, float, float)`<br>`vector2 max(vector2, vector2, vector2, vector2, vector2, vector2, vector2, vector2)`<br>`vector max(vector, vector, vector, vector, vector, vector, vector, vector)`<br>`vector4 max(vector4, vector4, vector4, vector4, vector4, vector4, vector4, vector4)` | yes |
| `min` | `int min(int, int)`<br>`float min(float, float)`<br>`vector2 min(vector2, vector2)`<br>`vector min(vector, vector)`<br>`vector4 min(vector4, vector4)`<br>`int min(int, int, int)`<br>`float min(float, float, float)`<br>`vector2 min(vector2, vector2, vector2)`<br>`vector min(vector, vector, vector)`<br>`vector4 min(vector4, vector4, vector4)`<br>`int min(int, int, int, int)`<br>`float min(float, float, float, float)`<br>`vector2 min(vector2, vector2, vector2, vector2)`<br>`vector min(vector, vector, vector, vector)`<br>`vector4 min(vector4, vector4, vector4, vector4)`<br>`int min(int, int, int, int, int)`<br>`float min(float, float, float, float, float)`<br>`vector2 min(vector2, vector2, vector2, vector2, vector2)`<br>`vector min(vector, vector, vector, vector, vector)`<br>`vector4 min(vector4, vector4, vector4, vector4, vector4)`<br>`int min(int, int, int, int, int, int)`<br>`float min(float, float, float, float, float, float)`<br>`vector2 min(vector2, vector2, vector2, vector2, vector2, vector2)`<br>`vector min(vector, vector, vector, vector, vector, vector)`<br>`vector4 min(vector4, vector4, vector4, vector4, vector4, vector4)`<br>`int min(int, int, int, int, int, int, int)`<br>`float min(float, float, float, float, float, float, float)`<br>`vector2 min(vector2, vector2, vector2, vector2, vector2, vector2, vector2)`<br>`vector min(vector, vector, vector, vector, vector, vector, vector)`<br>`vector4 min(vector4, vector4, vector4, vector4, vector4, vector4, vector4)`<br>`int min(int, int, int, int, int, int, int, int)`<br>`float min(float, float, float, float, float, float, float, float)`<br>`vector2 min(vector2, vector2, vector2, vector2, vector2, vector2, vector2, vector2)`<br>`vector min(vector, vector, vector, vector, vector, vector, vector, vector)`<br>`vector4 min(vector4, vector4, vector4, vector4, vector4, vector4, vector4, vector4)` | yes |
| `pow` | `float pow(float, float)`<br>`vector2 pow(vector2, vector2)`<br>`vector pow(vector, vector)`<br>`vector4 pow(vector4, vector4)`<br>`vector2 pow(vector2, float)`<br>`vector pow(vector, float)`<br>`vector4 pow(vector4, float)` | yes |
| `radians` | `float radians(float)`<br>`vector2 radians(vector2)`<br>`vector radians(vector)`<br>`vector4 radians(vector4)` | yes |
| `rint` | `float rint(float)`<br>`vector2 rint(vector2)`<br>`vector rint(vector)`<br>`vector4 rint(vector4)` | yes |
| `round` | `float round(float)`<br>`vector2 round(vector2)`<br>`vector round(vector)`<br>`vector4 round(vector4)` | yes |
| `select` | `int select(int, int, int)`<br>`float select(int, float, float)`<br>`string select(int, string, string)`<br>`vector2 select(int, vector2, vector2)`<br>`vector select(int, vector, vector)`<br>`vector4 select(int, vector4, vector4)`<br>`matrix2 select(int, matrix2, matrix2)`<br>`matrix3 select(int, matrix3, matrix3)`<br>`matrix select(int, matrix, matrix)` | yes |
| `sign` | `int sign(int)`<br>`float sign(float)`<br>`vector2 sign(vector2)`<br>`vector sign(vector)`<br>`vector4 sign(vector4)` | yes |
| `sin` | `float sin(float)`<br>`vector2 sin(vector2)`<br>`vector sin(vector)`<br>`vector4 sin(vector4)` | yes |
| `sinh` | `float sinh(float)`<br>`vector2 sinh(vector2)`<br>`vector sinh(vector)`<br>`vector4 sinh(vector4)` | yes |
| `smooth` | `float smooth(float, float, float)`<br>`float smooth(float, float, float, float)` | yes |
| `sqrt` | `float sqrt(float)`<br>`vector2 sqrt(vector2)`<br>`vector sqrt(vector)`<br>`vector4 sqrt(vector4)` | yes |
| `tan` | `float tan(float)`<br>`vector2 tan(vector2)`<br>`vector tan(vector)`<br>`vector4 tan(vector4)` | yes |
| `tanh` | `float tanh(float)`<br>`vector2 tanh(vector2)`<br>`vector tanh(vector)`<br>`vector4 tanh(vector4)` | yes |
| `trunc` | `float trunc(float)`<br>`vector2 trunc(vector2)`<br>`vector trunc(vector)`<br>`vector4 trunc(vector4)` | yes |

## vector

`src/snippet/functions-vector.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `avg` | `float avg(vector2)`<br>`float avg(vector)`<br>`float avg(vector4)` | yes |
| `cross` | `vector cross(vector, vector)` | yes |
| `distance` | `float distance(vector2, vector2)`<br>`float distance(vector, vector)`<br>`float distance(vector4, vector4)` | yes |
| `distance2` | `float distance2(vector2, vector2)`<br>`float distance2(vector, vector)`<br>`float distance2(vector4, vector4)` | yes |
| `dot` | `float dot(vector2, vector2)`<br>`float dot(vector, vector)`<br>`float dot(vector4, vector4)` | yes |
| `getcomp` | `float getcomp(vector2, int)`<br>`float getcomp(vector, int)`<br>`float getcomp(vector4, int)`<br>`float getcomp(matrix2, int, int)`<br>`float getcomp(matrix3, int, int)`<br>`float getcomp(matrix, int, int)` | yes |
| `length` | `float length(float)`<br>`float length(vector2)`<br>`float length(vector)`<br>`float length(vector4)` | yes |
| `length2` | `float length2(float)`<br>`float length2(vector2)`<br>`float length2(vector)`<br>`float length2(vector4)` | yes |
| `max` | `float max(vector2)`<br>`float max(vector)`<br>`float max(vector4)` | yes |
| `min` | `float min(vector2)`<br>`float min(vector)`<br>`float min(vector4)` | yes |
| `normalize` | `vector2 normalize(vector2)`<br>`vector normalize(vector)`<br>`vector4 normalize(vector4)` | yes |
| `reflect` | `vector reflect(vector, vector)` | yes |
| `refract` | `vector refract(vector, vector, float)` | yes |
| `setcomp` | `void setcomp(vector2 &, float, int)`<br>`void setcomp(vector &, float, int)`<br>`void setcomp(vector4 &, float, int)`<br>`void setcomp(matrix2 &, float, int, int)`<br>`void setcomp(matrix3 &, float, int, int)`<br>`void setcomp(matrix &, float, int, int)` | no |
| `sum` | `float sum(vector2)`<br>`float sum(vector)`<br>`float sum(vector4)` | yes |

## noise

`src/snippet/functions-noise.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `curlnoise` | `vector curlnoise(vector)`<br>`vector curlnoise(vector4)` | yes |
| `curlxnoise` | `vector curlxnoise(vector)`<br>`vector curlxnoise(vector4)` | yes |
| `noise` | `float noise(float)`<br>`vector noise(float)`<br>`float noise(float, float)`<br>`vector noise(float, float)`<br>`float noise(vector)`<br>`vector noise(vector)`<br>`float noise(vector4)`<br>`vector noise(vector4)` | yes |
| `onoise` | `float onoise(vector)`<br>`vector onoise(vector)`<br>`float onoise(vector, int, float, float)`<br>`vector onoise(vector, int, float, float)`<br>`float onoise(vector, int, int, int)`<br>`vector onoise(vector, int, int, int)`<br>`float onoise(vector, int, int, int, int, float, float)`<br>`vector onoise(vector, int, int, int, int, float, float)` | yes |
| `pnoise` | `float pnoise(float, int)`<br>`vector pnoise(float, int)`<br>`float pnoise(float, float, int, int)`<br>`vector pnoise(float, float, int, int)`<br>`float pnoise(vector, int, int, int)`<br>`vector pnoise(vector, int, int, int)`<br>`float pnoise(vector4, int, int, int, int)`<br>`vector pnoise(vector4, int, int, int, int)`<br>`float pnoise(vector, vector)`<br>`vector pnoise(vector, vector)`<br>`float pnoise(vector4, vector4)`<br>`vector pnoise(vector4, vector4)` | yes |
| `snoise` | `float snoise(vector)`<br>`vector snoise(vector)`<br>`float snoise(vector, int, float, float)`<br>`vector snoise(vector, int, float, float)`<br>`float snoise(vector, int, int, int)`<br>`vector snoise(vector, int, int, int)`<br>`float snoise(vector, int, int, int, int, float, float)`<br>`vector snoise(vector, int, int, int, int, float, float)` | yes |
| `xnoise` | `float xnoise(float)`<br>`vector xnoise(float)`<br>`float xnoise(float, float)`<br>`vector xnoise(float, float)`<br>`float xnoise(vector)`<br>`vector xnoise(vector)`<br>`float xnoise(vector4)`<br>`vector xnoise(vector4)` | yes |

## random

`src/snippet/functions-random.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `rand` | `float rand(float)`<br>`vector2 rand(float)`<br>`vector rand(float)`<br>`vector4 rand(float)`<br>`float rand(float, float)`<br>`vector2 rand(float, float)`<br>`vector rand(float, float)`<br>`vector4 rand(float, float)`<br>`float rand(vector2)`<br>`vector2 rand(vector2)`<br>`vector rand(vector2)`<br>`vector4 rand(vector2)`<br>`float rand(vector)`<br>`vector2 rand(vector)`<br>`vector rand(vector)`<br>`vector4 rand(vector)`<br>`float rand(vector4)`<br>`vector2 rand(vector4)`<br>`vector rand(vector4)`<br>`vector4 rand(vector4)` | yes |
| `random` | `float random(int)`<br>`vector2 random(int)`<br>`vector random(int)`<br>`vector4 random(int)`<br>`float random(float)`<br>`vector random(float)`<br>`vector4 random(float)`<br>`float random(int, int)`<br>`vector random(int, int)`<br>`vector4 random(int, int)`<br>`float random(float, float)`<br>`vector random(float, float)`<br>`vector4 random(float, float)`<br>`float random(vector)`<br>`vector random(vector)`<br>`vector4 random(vector)`<br>`float random(vector4)`<br>`vector random(vector4)`<br>`vector4 random(vector4)` | yes |

## string

`src/snippet/functions-string.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `atof` | `float atof(string)` | yes |
| `atoi` | `int atoi(string)`<br>`int atoi(string, int)` | yes |
| `chr` | `string chr(int)` | yes |
| `concat` | `string concat(string)`<br>`string concat(string, string)`<br>`string concat(string, string, string)`<br>`string concat(string, string, string, string)`<br>`string concat(string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string, string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string, string, string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string, string, string, string, string, string, string, string, string)`<br>`string concat(string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string)` | yes |
| `endswith` | `int endswith(string, string)` | yes |
| `find` | `int find(string, string)`<br>`int[] find(string, string)`<br>`int find(string, string, int)`<br>`int[] find(string, string, int)`<br>`int find(string, string, int, int)`<br>`int[] find(string, string, int, int)` | yes |
| `isalpha` | `int isalpha(string)` | yes |
| `isdigit` | `int isdigit(string)` | yes |
| `itoa` | `string itoa(int)` | yes |
| `join` | `string join(string[], string)` | yes |
| `lstrip` | `string lstrip(string)`<br>`string lstrip(string, string)` | yes |
| `match` | `int match(string, string)` | yes |
| `ord` | `int ord(string)` | yes |
| `re_find` | `string re_find(string, string)`<br>`string[] re_find(string, string)`<br>`string re_find(string, string, int)`<br>`string[] re_find(string, string, int)`<br>`string re_find(string, string, int, int)`<br>`string[] re_find(string, string, int, int)`<br>`int re_find(int[] &, int[] &, string, string)`<br>`int re_find(int[] &, int[] &, string, string, int)`<br>`int re_find(int[] &, int[] &, string, string, int, int)` | some |
| `re_match` | `int re_match(string, string)` | yes |
| `re_replace` | `string re_replace(string, string, string)`<br>`string re_replace(string, string, string, int)` | yes |
| `re_split` | `string[] re_split(string, string)`<br>`string[] re_split(string, string, int)` | yes |
| `replace` | `string replace(string, string, string)`<br>`string replace(string, string, string, int)` | yes |
| `rstrip` | `string rstrip(string)`<br>`string rstrip(string, string)` | yes |
| `split` | `string[] split(string)`<br>`string[] split(string, string)`<br>`string[] split(string, string, int)` | yes |
| `sprintf` | `string sprintf(string, ...)` | yes |
| `startswith` | `int startswith(string, string)` | yes |
| `strip` | `string strip(string)`<br>`string strip(string, string)` | yes |
| `strlen` | `int strlen(string)` | yes |
| `tolower` | `string tolower(string)` | yes |
| `toupper` | `string toupper(string)` | yes |

## array

`src/snippet/functions-array.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `append` | `void append(int[] &, int)`<br>`void append(int[] &, int[])`<br>`void append(float[] &, float)`<br>`void append(float[] &, float[])`<br>`void append(vector2[] &, vector2)`<br>`void append(vector2[] &, vector2[])`<br>`void append(vector[] &, vector)`<br>`void append(vector[] &, vector[])`<br>`void append(vector4[] &, vector4)`<br>`void append(vector4[] &, vector4[])`<br>`void append(matrix2[] &, matrix2)`<br>`void append(matrix2[] &, matrix2[])`<br>`void append(matrix3[] &, matrix3)`<br>`void append(matrix3[] &, matrix3[])`<br>`void append(matrix[] &, matrix)`<br>`void append(matrix[] &, matrix[])`<br>`void append(string[] &, string)`<br>`void append(string[] &, string[])`<br>`void append(dict[] &, dict)`<br>`void append(dict[] &, dict[])` | no |
| `argsort` | `int[] argsort(int[])`<br>`int[] argsort(float[])`<br>`int[] argsort(string[])` | yes |
| `avg` | `float avg(float[])`<br>`vector2 avg(vector2[])`<br>`vector avg(vector[])`<br>`vector4 avg(vector4[])` | yes |
| `find` | `int find(int[], int)`<br>`int find(int[], int, int)`<br>`int find(int[], int, int, int)`<br>`int find(float[], float)`<br>`int find(float[], float, int)`<br>`int find(float[], float, int, int)`<br>`int find(vector2[], vector2)`<br>`int find(vector2[], vector2, int)`<br>`int find(vector2[], vector2, int, int)`<br>`int find(vector[], vector)`<br>`int find(vector[], vector, int)`<br>`int find(vector[], vector, int, int)`<br>`int find(vector4[], vector4)`<br>`int find(vector4[], vector4, int)`<br>`int find(vector4[], vector4, int, int)`<br>`int find(matrix2[], matrix2)`<br>`int find(matrix2[], matrix2, int)`<br>`int find(matrix2[], matrix2, int, int)`<br>`int find(matrix3[], matrix3)`<br>`int find(matrix3[], matrix3, int)`<br>`int find(matrix3[], matrix3, int, int)`<br>`int find(matrix[], matrix)`<br>`int find(matrix[], matrix, int)`<br>`int find(matrix[], matrix, int, int)`<br>`int find(string[], string)`<br>`int find(string[], string, int)`<br>`int find(string[], string, int, int)` | yes |
| `insert` | `void insert(int[] &, int, int)`<br>`void insert(int[] &, int, int[])`<br>`void insert(float[] &, int, float)`<br>`void insert(float[] &, int, float[])`<br>`void insert(vector2[] &, int, vector2)`<br>`void insert(vector2[] &, int, vector2[])`<br>`void insert(vector[] &, int, vector)`<br>`void insert(vector[] &, int, vector[])`<br>`void insert(vector4[] &, int, vector4)`<br>`void insert(vector4[] &, int, vector4[])`<br>`void insert(matrix2[] &, int, matrix2)`<br>`void insert(matrix2[] &, int, matrix2[])`<br>`void insert(matrix3[] &, int, matrix3)`<br>`void insert(matrix3[] &, int, matrix3[])`<br>`void insert(matrix[] &, int, matrix)`<br>`void insert(matrix[] &, int, matrix[])`<br>`void insert(string[] &, int, string)`<br>`void insert(string[] &, int, string[])`<br>`void insert(dict[] &, int, dict)`<br>`void insert(dict[] &, int, dict[])` | no |
| `isvalidindex` | `int isvalidindex(int[], int)`<br>`int isvalidindex(float[], int)`<br>`int isvalidindex(vector2[], int)`<br>`int isvalidindex(vector[], int)`<br>`int isvalidindex(vector4[], int)`<br>`int isvalidindex(matrix2[], int)`<br>`int isvalidindex(matrix3[], int)`<br>`int isvalidindex(matrix[], int)`<br>`int isvalidindex(string[], int)`<br>`int isvalidindex(dict[], int)` | yes |
| `max` | `int max(int[])`<br>`float max(float[])`<br>`string max(string[])`<br>`vector2 max(vector2[])`<br>`vector max(vector[])`<br>`vector4 max(vector4[])` | yes |
| `min` | `int min(int[])`<br>`float min(float[])`<br>`string min(string[])`<br>`vector2 min(vector2[])`<br>`vector min(vector[])`<br>`vector4 min(vector4[])` | yes |
| `pop` | `int pop(int[] &)`<br>`int pop(int[] &, int)`<br>`float pop(float[] &)`<br>`float pop(float[] &, int)`<br>`vector2 pop(vector2[] &)`<br>`vector2 pop(vector2[] &, int)`<br>`vector pop(vector[] &)`<br>`vector pop(vector[] &, int)`<br>`vector4 pop(vector4[] &)`<br>`vector4 pop(vector4[] &, int)`<br>`matrix2 pop(matrix2[] &)`<br>`matrix2 pop(matrix2[] &, int)`<br>`matrix3 pop(matrix3[] &)`<br>`matrix3 pop(matrix3[] &, int)`<br>`matrix pop(matrix[] &)`<br>`matrix pop(matrix[] &, int)`<br>`string pop(string[] &)`<br>`string pop(string[] &, int)`<br>`dict pop(dict[] &)`<br>`dict pop(dict[] &, int)` | no |
| `push` | `void push(int[] &, int)`<br>`void push(int[] &, int[])`<br>`void push(float[] &, float)`<br>`void push(float[] &, float[])`<br>`void push(vector2[] &, vector2)`<br>`void push(vector2[] &, vector2[])`<br>`void push(vector[] &, vector)`<br>`void push(vector[] &, vector[])`<br>`void push(vector4[] &, vector4)`<br>`void push(vector4[] &, vector4[])`<br>`void push(matrix2[] &, matrix2)`<br>`void push(matrix2[] &, matrix2[])`<br>`void push(matrix3[] &, matrix3)`<br>`void push(matrix3[] &, matrix3[])`<br>`void push(matrix[] &, matrix)`<br>`void push(matrix[] &, matrix[])`<br>`void push(string[] &, string)`<br>`void push(string[] &, string[])`<br>`void push(dict[] &, dict)`<br>`void push(dict[] &, dict[])` | no |
| `removeindex` | `int removeindex(int[] &, int)`<br>`float removeindex(float[] &, int)`<br>`vector2 removeindex(vector2[] &, int)`<br>`vector removeindex(vector[] &, int)`<br>`vector4 removeindex(vector4[] &, int)`<br>`matrix2 removeindex(matrix2[] &, int)`<br>`matrix3 removeindex(matrix3[] &, int)`<br>`matrix removeindex(matrix[] &, int)`<br>`string removeindex(string[] &, int)`<br>`dict removeindex(dict[] &, int)` | no |
| `removevalue` | `int removevalue(int[] &, int)`<br>`int removevalue(float[] &, float)`<br>`int removevalue(vector2[] &, vector2)`<br>`int removevalue(vector[] &, vector)`<br>`int removevalue(vector4[] &, vector4)`<br>`int removevalue(matrix2[] &, matrix2)`<br>`int removevalue(matrix3[] &, matrix3)`<br>`int removevalue(matrix[] &, matrix)`<br>`int removevalue(string[] &, string)` | no |
| `reorder` | `int[] reorder(int[], int[])`<br>`float[] reorder(float[], int[])`<br>`vector2[] reorder(vector2[], int[])`<br>`vector[] reorder(vector[], int[])`<br>`vector4[] reorder(vector4[], int[])`<br>`matrix2[] reorder(matrix2[], int[])`<br>`matrix3[] reorder(matrix3[], int[])`<br>`matrix[] reorder(matrix[], int[])`<br>`string[] reorder(string[], int[])`<br>`dict[] reorder(dict[], int[])` | yes |
| `resize` | `void resize(int[] &, int)`<br>`void resize(int[] &, int, int)`<br>`void resize(float[] &, int)`<br>`void resize(float[] &, int, float)`<br>`void resize(vector2[] &, int)`<br>`void resize(vector2[] &, int, vector2)`<br>`void resize(vector[] &, int)`<br>`void resize(vector[] &, int, vector)`<br>`void resize(vector4[] &, int)`<br>`void resize(vector4[] &, int, vector4)`<br>`void resize(matrix2[] &, int)`<br>`void resize(matrix2[] &, int, matrix2)`<br>`void resize(matrix3[] &, int)`<br>`void resize(matrix3[] &, int, matrix3)`<br>`void resize(matrix[] &, int)`<br>`void resize(matrix[] &, int, matrix)`<br>`void resize(string[] &, int)`<br>`void resize(string[] &, int, string)`<br>`void resize(dict[] &, int)`<br>`void resize(dict[] &, int, dict)` | no |
| `reverse` | `int[] reverse(int[])`<br>`float[] reverse(float[])`<br>`vector2[] reverse(vector2[])`<br>`vector[] reverse(vector[])`<br>`vector4[] reverse(vector4[])`<br>`matrix2[] reverse(matrix2[])`<br>`matrix3[] reverse(matrix3[])`<br>`matrix[] reverse(matrix[])`<br>`string[] reverse(string[])`<br>`dict[] reverse(dict[])` | yes |
| `slice` | `int[] slice(int[], int, int)`<br>`int[] slice(int[], int, int, int)`<br>`int[] slice(int[], int, int, int, int, int)`<br>`float[] slice(float[], int, int)`<br>`float[] slice(float[], int, int, int)`<br>`float[] slice(float[], int, int, int, int, int)`<br>`vector2[] slice(vector2[], int, int)`<br>`vector2[] slice(vector2[], int, int, int)`<br>`vector2[] slice(vector2[], int, int, int, int, int)`<br>`vector[] slice(vector[], int, int)`<br>`vector[] slice(vector[], int, int, int)`<br>`vector[] slice(vector[], int, int, int, int, int)`<br>`vector4[] slice(vector4[], int, int)`<br>`vector4[] slice(vector4[], int, int, int)`<br>`vector4[] slice(vector4[], int, int, int, int, int)`<br>`matrix2[] slice(matrix2[], int, int)`<br>`matrix2[] slice(matrix2[], int, int, int)`<br>`matrix2[] slice(matrix2[], int, int, int, int, int)`<br>`matrix3[] slice(matrix3[], int, int)`<br>`matrix3[] slice(matrix3[], int, int, int)`<br>`matrix3[] slice(matrix3[], int, int, int, int, int)`<br>`matrix[] slice(matrix[], int, int)`<br>`matrix[] slice(matrix[], int, int, int)`<br>`matrix[] slice(matrix[], int, int, int, int, int)`<br>`string[] slice(string[], int, int)`<br>`string[] slice(string[], int, int, int)`<br>`string[] slice(string[], int, int, int, int, int)`<br>`dict[] slice(dict[], int, int)`<br>`dict[] slice(dict[], int, int, int)`<br>`dict[] slice(dict[], int, int, int, int, int)` | yes |
| `sort` | `int[] sort(int[])`<br>`float[] sort(float[])`<br>`string[] sort(string[])` | yes |
| `sum` | `int sum(int[])`<br>`float sum(float[])`<br>`vector2 sum(vector2[])`<br>`vector sum(vector[])`<br>`vector4 sum(vector4[])` | yes |

## dict

`src/snippet/functions-dict.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `isvalidindex` | `int isvalidindex(dict, string)` | yes |
| `keys` | `string[] keys(dict)` | yes |
| `removeindex` | `int removeindex(dict &, string)` | no |

## matrix

`src/snippet/functions-matrix.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `cracktransform` | `vector cracktransform(int, int, int, vector, vector, matrix)`<br>`vector cracktransform(int, int, int, vector, matrix)`<br>`void cracktransform(int, int, vector, vector, matrix, vector &, vector &, vector &, vector &)`<br>`void cracktransform(int, int, vector, matrix, vector &, vector &, vector &)` | some |
| `determinant` | `float determinant(matrix2)`<br>`float determinant(matrix3)`<br>`float determinant(matrix)` | yes |
| `dihedral` | `matrix3 dihedral(vector, vector)`<br>`vector4 dihedral(vector, vector)` | yes |
| `eulertoquaternion` | `vector4 eulertoquaternion(vector, int)` | yes |
| `ident` | `matrix2 ident()`<br>`matrix3 ident()`<br>`matrix ident()` | yes |
| `invert` | `matrix2 invert(matrix2)`<br>`matrix3 invert(matrix3)`<br>`matrix invert(matrix)` | yes |
| `lookat` | `matrix3 lookat(vector, vector)`<br>`matrix3 lookat(vector, vector, float)`<br>`matrix3 lookat(vector, vector, vector)`<br>`vector lookat(vector, vector, float, int)`<br>`vector lookat(vector, vector, vector, int)` | yes |
| `maketransform` | `matrix3 maketransform(vector, vector)`<br>`matrix3 maketransform(int, vector)`<br>`matrix maketransform(vector, vector, vector)`<br>`matrix maketransform(int, int, vector, vector)`<br>`matrix maketransform(int, int, vector, vector, vector)`<br>`matrix maketransform(int, int, vector, vector, vector, vector)`<br>`matrix maketransform(int, int, vector, vector, vector, vector, vector)`<br>`matrix maketransform(int, int, vector, vector, vector, vector, vector, vector)` | yes |
| `prerotate` | `void prerotate(matrix3 &, float, vector)`<br>`void prerotate(matrix3 &, vector, int)`<br>`void prerotate(matrix3 &, float, int)`<br>`void prerotate(matrix &, float, vector)`<br>`void prerotate(matrix &, vector, int)`<br>`void prerotate(matrix &, float, int)` | no |
| `prescale` | `void prescale(matrix3 &, vector)`<br>`void prescale(matrix &, vector)` | no |
| `pretranslate` | `void pretranslate(matrix &, vector)` | no |
| `qconvert` | `matrix3 qconvert(vector4)`<br>`vector qconvert(vector4)`<br>`matrix qconvert(vector4, vector)` | yes |
| `qinvert` | `vector4 qinvert(vector4)` | yes |
| `qmultiply` | `vector4 qmultiply(vector4, vector4)` | yes |
| `qrotate` | `vector qrotate(vector4, vector)` | yes |
| `quaternion` | `vector4 quaternion(matrix3)`<br>`vector4 quaternion(float, vector)`<br>`vector4 quaternion(vector)` | yes |
| `quaterniontoeuler` | `vector quaterniontoeuler(vector4, int)` | yes |
| `rotate` | `void rotate(matrix2 &, float)`<br>`void rotate(matrix3 &, float, vector)`<br>`void rotate(matrix3 &, vector, int)`<br>`void rotate(matrix3 &, float, int)`<br>`void rotate(matrix &, float, vector)`<br>`void rotate(matrix &, vector, int)`<br>`void rotate(matrix &, float, int)` | no |
| `scale` | `void scale(matrix2 &, vector2)`<br>`void scale(matrix3 &, vector)`<br>`void scale(matrix &, vector)` | no |
| `slerp` | `vector4 slerp(vector4, vector4, float)`<br>`matrix3 slerp(matrix3, matrix3, float)`<br>`matrix slerp(matrix, matrix, float)` | yes |
| `translate` | `void translate(matrix &, vector)`<br>`void translate(matrix &, vector4)` | no |
| `transpose` | `matrix2 transpose(matrix2)`<br>`matrix3 transpose(matrix3)`<br>`matrix transpose(matrix)` | yes |

## geometry

`src/snippet/functions-geometry.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `addpoint` | `int addpoint(int, vector)` | no |
| `geoself` | `int geoself()` | no |
| `point` | `int point(int, string, int)`<br>`int point(string, string, int)`<br>`float point(int, string, int)`<br>`float point(string, string, int)`<br>`vector2 point(int, string, int)`<br>`vector2 point(string, string, int)`<br>`vector point(int, string, int)`<br>`vector point(string, string, int)`<br>`vector4 point(int, string, int)`<br>`vector4 point(string, string, int)`<br>`matrix2 point(int, string, int)`<br>`matrix2 point(string, string, int)`<br>`matrix3 point(int, string, int)`<br>`matrix3 point(string, string, int)`<br>`matrix point(int, string, int)`<br>`matrix point(string, string, int)`<br>`string point(int, string, int)`<br>`string point(string, string, int)` | no |

## attrib

`src/snippet/functions-attrib.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `attrib` | `int attrib(int, string, string, int)`<br>`int attrib(string, string, string, int)`<br>`float attrib(int, string, string, int)`<br>`float attrib(string, string, string, int)`<br>`vector2 attrib(int, string, string, int)`<br>`vector2 attrib(string, string, string, int)`<br>`vector attrib(int, string, string, int)`<br>`vector attrib(string, string, string, int)`<br>`vector4 attrib(int, string, string, int)`<br>`vector4 attrib(string, string, string, int)`<br>`matrix2 attrib(int, string, string, int)`<br>`matrix2 attrib(string, string, string, int)`<br>`matrix3 attrib(int, string, string, int)`<br>`matrix3 attrib(string, string, string, int)`<br>`matrix attrib(int, string, string, int)`<br>`matrix attrib(string, string, string, int)`<br>`string attrib(int, string, string, int)`<br>`string attrib(string, string, string, int)` | no |
| `attribsize` | `int attribsize(int, string, string)`<br>`int attribsize(string, string, string)` | no |
| `attribtype` | `int attribtype(int, string, string)`<br>`int attribtype(string, string, string)` | no |
| `detail` | `int detail(int, string)`<br>`int detail(string, string)`<br>`float detail(int, string)`<br>`float detail(string, string)`<br>`vector2 detail(int, string)`<br>`vector2 detail(string, string)`<br>`vector detail(int, string)`<br>`vector detail(string, string)`<br>`vector4 detail(int, string)`<br>`vector4 detail(string, string)`<br>`matrix2 detail(int, string)`<br>`matrix2 detail(string, string)`<br>`matrix3 detail(int, string)`<br>`matrix3 detail(string, string)`<br>`matrix detail(int, string)`<br>`matrix detail(string, string)`<br>`string detail(int, string)`<br>`string detail(string, string)`<br>`int detail(int, string, int)`<br>`int detail(string, string, int)`<br>`float detail(int, string, int)`<br>`float detail(string, string, int)`<br>`vector2 detail(int, string, int)`<br>`vector2 detail(string, string, int)`<br>`vector detail(int, string, int)`<br>`vector detail(string, string, int)`<br>`vector4 detail(int, string, int)`<br>`vector4 detail(string, string, int)`<br>`matrix2 detail(int, string, int)`<br>`matrix2 detail(string, string, int)`<br>`matrix3 detail(int, string, int)`<br>`matrix3 detail(string, string, int)`<br>`matrix detail(int, string, int)`<br>`matrix detail(string, string, int)`<br>`string detail(int, string, int)`<br>`string detail(string, string, int)` | no |
| `detailattribsize` | `int detailattribsize(int, string)`<br>`int detailattribsize(string, string)` | no |
| `detailattribtype` | `int detailattribtype(int, string)`<br>`int detailattribtype(string, string)` | no |
| `hasattrib` | `int hasattrib(int, string, string)`<br>`int hasattrib(string, string, string)` | no |
| `hasdetailattrib` | `int hasdetailattrib(int, string)`<br>`int hasdetailattrib(string, string)` | no |
| `haspointattrib` | `int haspointattrib(int, string)`<br>`int haspointattrib(string, string)` | no |
| `hasprimattrib` | `int hasprimattrib(int, string)`<br>`int hasprimattrib(string, string)` | no |
| `hasvertexattrib` | `int hasvertexattrib(int, string)`<br>`int hasvertexattrib(string, string)` | no |
| `npoints` | `int npoints(int)`<br>`int npoints(string)` | no |
| `nprimitives` | `int nprimitives(int)`<br>`int nprimitives(string)` | no |
| `nvertices` | `int nvertices(int)`<br>`int nvertices(string)` | no |
| `pointattribsize` | `int pointattribsize(int, string)`<br>`int pointattribsize(string, string)` | no |
| `pointattribtype` | `int pointattribtype(int, string)`<br>`int pointattribtype(string, string)` | no |
| `prim` | `int prim(int, string, int)`<br>`int prim(string, string, int)`<br>`float prim(int, string, int)`<br>`float prim(string, string, int)`<br>`vector2 prim(int, string, int)`<br>`vector2 prim(string, string, int)`<br>`vector prim(int, string, int)`<br>`vector prim(string, string, int)`<br>`vector4 prim(int, string, int)`<br>`vector4 prim(string, string, int)`<br>`matrix2 prim(int, string, int)`<br>`matrix2 prim(string, string, int)`<br>`matrix3 prim(int, string, int)`<br>`matrix3 prim(string, string, int)`<br>`matrix prim(int, string, int)`<br>`matrix prim(string, string, int)`<br>`string prim(int, string, int)`<br>`string prim(string, string, int)` | no |
| `primattribsize` | `int primattribsize(int, string)`<br>`int primattribsize(string, string)` | no |
| `primattribtype` | `int primattribtype(int, string)`<br>`int primattribtype(string, string)` | no |
| `vertex` | `int vertex(int, string, int)`<br>`int vertex(string, string, int)`<br>`float vertex(int, string, int)`<br>`float vertex(string, string, int)`<br>`vector2 vertex(int, string, int)`<br>`vector2 vertex(string, string, int)`<br>`vector vertex(int, string, int)`<br>`vector vertex(string, string, int)`<br>`vector4 vertex(int, string, int)`<br>`vector4 vertex(string, string, int)`<br>`matrix2 vertex(int, string, int)`<br>`matrix2 vertex(string, string, int)`<br>`matrix3 vertex(int, string, int)`<br>`matrix3 vertex(string, string, int)`<br>`matrix vertex(int, string, int)`<br>`matrix vertex(string, string, int)`<br>`string vertex(int, string, int)`<br>`string vertex(string, string, int)`<br>`int vertex(int, string, int, int)`<br>`int vertex(string, string, int, int)`<br>`float vertex(int, string, int, int)`<br>`float vertex(string, string, int, int)`<br>`vector2 vertex(int, string, int, int)`<br>`vector2 vertex(string, string, int, int)`<br>`vector vertex(int, string, int, int)`<br>`vector vertex(string, string, int, int)`<br>`vector4 vertex(int, string, int, int)`<br>`vector4 vertex(string, string, int, int)`<br>`matrix2 vertex(int, string, int, int)`<br>`matrix2 vertex(string, string, int, int)`<br>`matrix3 vertex(int, string, int, int)`<br>`matrix3 vertex(string, string, int, int)`<br>`matrix vertex(int, string, int, int)`<br>`matrix vertex(string, string, int, int)`<br>`string vertex(int, string, int, int)`<br>`string vertex(string, string, int, int)` | no |
| `vertexattribsize` | `int vertexattribsize(int, string)`<br>`int vertexattribsize(string, string)` | no |
| `vertexattribtype` | `int vertexattribtype(int, string)`<br>`int vertexattribtype(string, string)` | no |

## topology

`src/snippet/functions-topology.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `neighbour` | `int neighbour(int, int, int)` | no |
| `neighbourcount` | `int neighbourcount(int, int)` | no |
| `neighbours` | `int[] neighbours(int, int)` | no |
| `pointprims` | `int[] pointprims(int, int)` | no |
| `pointvertices` | `int[] pointvertices(int, int)` | no |
| `primpoint` | `int primpoint(int, int, int)` | no |
| `primpoints` | `int[] primpoints(int, int)` | no |
| `primvertexcount` | `int primvertexcount(int, int)` | no |
| `primvertices` | `int[] primvertices(int, int)` | no |
| `vertexindex` | `int vertexindex(int, int, int)` | no |
| `vertexpoint` | `int vertexpoint(int, int)` | no |
| `vertexprim` | `int vertexprim(int, int)` | no |
| `vertexprimindex` | `int vertexprimindex(int, int)` | no |

## hedge

`src/snippet/functions-hedge.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `hedge_dstpoint` | `int hedge_dstpoint(int, int)` | no |
| `hedge_dstvertex` | `int hedge_dstvertex(int, int)` | no |
| `hedge_equivcount` | `int hedge_equivcount(int, int)` | no |
| `hedge_isequiv` | `int hedge_isequiv(int, int, int)` | no |
| `hedge_isprimary` | `int hedge_isprimary(int, int)` | no |
| `hedge_isvalid` | `int hedge_isvalid(int, int)` | no |
| `hedge_next` | `int hedge_next(int, int)` | no |
| `hedge_nextequiv` | `int hedge_nextequiv(int, int)` | no |
| `hedge_postdstpoint` | `int hedge_postdstpoint(int, int)` | no |
| `hedge_presrcpoint` | `int hedge_presrcpoint(int, int)` | no |
| `hedge_prev` | `int hedge_prev(int, int)` | no |
| `hedge_prim` | `int hedge_prim(int, int)` | no |
| `hedge_primary` | `int hedge_primary(int, int)` | no |
| `hedge_srcpoint` | `int hedge_srcpoint(int, int)` | no |
| `hedge_srcvertex` | `int hedge_srcvertex(int, int)` | no |
| `pointhedge` | `int pointhedge(int, int)`<br>`int pointhedge(int, int, int)` | no |
| `primhedge` | `int primhedge(int, int)` | no |
| `vertexhedge` | `int vertexhedge(int, int)` | no |

## spatial

`src/snippet/functions-spatial.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `nearpoint` | `int nearpoint(int, vector)`<br>`int nearpoint(int, vector, float)`<br>`int nearpoint(int, string, vector)`<br>`int nearpoint(int, string, vector, float)` | no |
| `nearpoints` | `int[] nearpoints(int, vector, float)`<br>`int[] nearpoints(int, vector, float, int)`<br>`int[] nearpoints(int, string, vector, float)`<br>`int[] nearpoints(int, string, vector, float, int)` | no |
| `pcfind` | `int[] pcfind(int, string, vector, float, int)`<br>`int[] pcfind(int, string, string, vector, float, int)`<br>`int[] pcfind(int, string, vector, float, int, float[] &)`<br>`int[] pcfind(int, string, string, vector, float, int, float[] &)` | no |

## edit

`src/snippet/functions-edit.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `addpoint` | `int addpoint(int, int)` | no |
| `addprim` | `int addprim(int, string)`<br>`int addprim(int, string, int)`<br>`int addprim(int, string, int, int)`<br>`int addprim(int, string, int, int, int)`<br>`int addprim(int, string, int, int, int, int)`<br>`int addprim(int, string, int[])` | no |
| `addvertex` | `int addvertex(int, int, int)` | no |
| `removepoint` | `int removepoint(int, int)`<br>`int removepoint(int, int, int)` | no |
| `removeprim` | `int removeprim(int, int, int)` | no |
| `removevertex` | `int removevertex(int, int)` | no |
| `setattrib` | `int setattrib(int, string, string, int, int, int)`<br>`int setattrib(int, string, string, int, int, int, string)`<br>`int setattrib(int, string, string, int, int, float)`<br>`int setattrib(int, string, string, int, int, float, string)`<br>`int setattrib(int, string, string, int, int, vector2)`<br>`int setattrib(int, string, string, int, int, vector2, string)`<br>`int setattrib(int, string, string, int, int, vector)`<br>`int setattrib(int, string, string, int, int, vector, string)`<br>`int setattrib(int, string, string, int, int, vector4)`<br>`int setattrib(int, string, string, int, int, vector4, string)`<br>`int setattrib(int, string, string, int, int, matrix2)`<br>`int setattrib(int, string, string, int, int, matrix2, string)`<br>`int setattrib(int, string, string, int, int, matrix3)`<br>`int setattrib(int, string, string, int, int, matrix3, string)`<br>`int setattrib(int, string, string, int, int, matrix)`<br>`int setattrib(int, string, string, int, int, matrix, string)`<br>`int setattrib(int, string, string, int, int, string)`<br>`int setattrib(int, string, string, int, int, string, string)` | no |
| `setdetailattrib` | `int setdetailattrib(int, string, int)`<br>`int setdetailattrib(int, string, int, string)`<br>`int setdetailattrib(int, string, float)`<br>`int setdetailattrib(int, string, float, string)`<br>`int setdetailattrib(int, string, vector2)`<br>`int setdetailattrib(int, string, vector2, string)`<br>`int setdetailattrib(int, string, vector)`<br>`int setdetailattrib(int, string, vector, string)`<br>`int setdetailattrib(int, string, vector4)`<br>`int setdetailattrib(int, string, vector4, string)`<br>`int setdetailattrib(int, string, matrix2)`<br>`int setdetailattrib(int, string, matrix2, string)`<br>`int setdetailattrib(int, string, matrix3)`<br>`int setdetailattrib(int, string, matrix3, string)`<br>`int setdetailattrib(int, string, matrix)`<br>`int setdetailattrib(int, string, matrix, string)`<br>`int setdetailattrib(int, string, string)`<br>`int setdetailattrib(int, string, string, string)` | no |
| `setpointattrib` | `int setpointattrib(int, string, int, int)`<br>`int setpointattrib(int, string, int, int, string)`<br>`int setpointattrib(int, string, int, float)`<br>`int setpointattrib(int, string, int, float, string)`<br>`int setpointattrib(int, string, int, vector2)`<br>`int setpointattrib(int, string, int, vector2, string)`<br>`int setpointattrib(int, string, int, vector)`<br>`int setpointattrib(int, string, int, vector, string)`<br>`int setpointattrib(int, string, int, vector4)`<br>`int setpointattrib(int, string, int, vector4, string)`<br>`int setpointattrib(int, string, int, matrix2)`<br>`int setpointattrib(int, string, int, matrix2, string)`<br>`int setpointattrib(int, string, int, matrix3)`<br>`int setpointattrib(int, string, int, matrix3, string)`<br>`int setpointattrib(int, string, int, matrix)`<br>`int setpointattrib(int, string, int, matrix, string)`<br>`int setpointattrib(int, string, int, string)`<br>`int setpointattrib(int, string, int, string, string)` | no |
| `setprimattrib` | `int setprimattrib(int, string, int, int)`<br>`int setprimattrib(int, string, int, int, string)`<br>`int setprimattrib(int, string, int, float)`<br>`int setprimattrib(int, string, int, float, string)`<br>`int setprimattrib(int, string, int, vector2)`<br>`int setprimattrib(int, string, int, vector2, string)`<br>`int setprimattrib(int, string, int, vector)`<br>`int setprimattrib(int, string, int, vector, string)`<br>`int setprimattrib(int, string, int, vector4)`<br>`int setprimattrib(int, string, int, vector4, string)`<br>`int setprimattrib(int, string, int, matrix2)`<br>`int setprimattrib(int, string, int, matrix2, string)`<br>`int setprimattrib(int, string, int, matrix3)`<br>`int setprimattrib(int, string, int, matrix3, string)`<br>`int setprimattrib(int, string, int, matrix)`<br>`int setprimattrib(int, string, int, matrix, string)`<br>`int setprimattrib(int, string, int, string)`<br>`int setprimattrib(int, string, int, string, string)` | no |
| `setvertexattrib` | `int setvertexattrib(int, string, int, int, int)`<br>`int setvertexattrib(int, string, int, int, int, string)`<br>`int setvertexattrib(int, string, int, int, float)`<br>`int setvertexattrib(int, string, int, int, float, string)`<br>`int setvertexattrib(int, string, int, int, vector2)`<br>`int setvertexattrib(int, string, int, int, vector2, string)`<br>`int setvertexattrib(int, string, int, int, vector)`<br>`int setvertexattrib(int, string, int, int, vector, string)`<br>`int setvertexattrib(int, string, int, int, vector4)`<br>`int setvertexattrib(int, string, int, int, vector4, string)`<br>`int setvertexattrib(int, string, int, int, matrix2)`<br>`int setvertexattrib(int, string, int, int, matrix2, string)`<br>`int setvertexattrib(int, string, int, int, matrix3)`<br>`int setvertexattrib(int, string, int, int, matrix3, string)`<br>`int setvertexattrib(int, string, int, int, matrix)`<br>`int setvertexattrib(int, string, int, int, matrix, string)`<br>`int setvertexattrib(int, string, int, int, string)`<br>`int setvertexattrib(int, string, int, int, string, string)` | no |

## groups

`src/snippet/functions-groups.ts`

| Function | Overloads | Expressions |
| --- | --- | --- |
| `expandpointgroup` | `int[] expandpointgroup(int, string)` | no |
| `expandprimgroup` | `int[] expandprimgroup(int, string)` | no |
| `expandvertexgroup` | `int[] expandvertexgroup(int, string)` | no |
| `inpointgroup` | `int inpointgroup(int, string, int)` | no |
| `inprimgroup` | `int inprimgroup(int, string, int)` | no |
| `invertexgroup` | `int invertexgroup(int, string, int)` | no |
| `npointsgroup` | `int npointsgroup(int, string)` | no |
| `nprimitivesgroup` | `int nprimitivesgroup(int, string)` | no |
| `nverticesgroup` | `int nverticesgroup(int, string)` | no |
| `setpointgroup` | `int setpointgroup(int, string, int, int)`<br>`int setpointgroup(int, string, int, int, string)` | no |
| `setprimgroup` | `int setprimgroup(int, string, int, int)`<br>`int setprimgroup(int, string, int, int, string)` | no |
| `setvertexgroup` | `int setvertexgroup(int, string, int, int, int)`<br>`int setvertexgroup(int, string, int, int, int, string)` | no |
