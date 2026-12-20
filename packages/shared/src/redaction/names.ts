// Nombres de pila comunes en Argentina, para el detector de nombres (#322). Es de mejor esfuerzo:
// no cubre todos los nombres y no pretende hacerlo (R6). Sin tildes ni mayúsculas, ver `fold`.
const FIRST_NAMES = `
juan pedro carlos jose luis miguel jorge ricardo roberto daniel martin pablo diego fernando sergio
alejandro gustavo marcelo hernan gabriel sebastian nicolas matias federico facundo lucas mateo
tomas agustin maximiliano leandro cristian emiliano gonzalo ezequiel ignacio joaquin bruno alberto
hector oscar raul mario eduardo walter ruben ramon claudio nestor andres javier rodrigo esteban
damian emanuel lautaro thiago benjamin valentin bautista ramiro axel brian kevin leonardo marcos
mauricio guillermo armando antonio manuel francisco enrique osvaldo horacio adrian ivan nahuel
dante luciano cristobal santino lisandro german ariel cesar hugo victor anibal felipe rodolfo
gerardo maria ana laura carolina paula lucia sofia valentina camila florencia julieta agustina
micaela romina veronica claudia silvia marta susana patricia graciela monica alejandra gabriela
andrea cecilia daniela mariana lorena karina marcela viviana liliana norma sandra beatriz elena
cristina noelia rocio brenda candela celeste constanza delfina emilia eugenia fiorella josefina
magdalena martina melina nadia pamela priscila renata sabrina tamara vanesa yamila ailen
antonella bianca catalina elisa estela ines irma isabel lidia lola mabel nora olga raquel rita
rosana ruth stella teresa virginia yolanda zulma natalia jimena daiana evelyn lara ludmila gisela
malena maite gaston tobias lorenzo jeremias
`
  .split(/\s+/u)
  .filter(Boolean);

// Nombres que también son palabras, lugares o meses: solo se tachan con un disparador de contexto
// ("me atendió Rosa"), nunca sueltos (R7).
const AMBIGUOUS_NAMES = `
rosa luz paz sol pilar rosario mercedes santiago victoria soledad jazmin esperanza gloria dolores
consuelo amparo estrella cielo julio marzo abril mayo carmen angeles belen lujan milagros guadalupe
trinidad nieves candelaria lourdes salvador lucas clara franco barbara guadalupe
`
  .split(/\s+/u)
  .filter(Boolean);

/** Minúsculas y sin tildes, con la misma longitud que el original (una unidad por unidad). */
export function fold(text: string): string {
  let result = '';
  for (const character of text) {
    const base = character.normalize('NFD')[0] ?? character;
    result += base.toLowerCase();
  }
  return result;
}

const firstNames = new Set(FIRST_NAMES.map(fold));
const ambiguousNames = new Set(AMBIGUOUS_NAMES.map(fold));

export const isFirstName = (word: string) => firstNames.has(fold(word));
export const isAmbiguousName = (word: string) => ambiguousNames.has(fold(word));

// Palabras con mayúscula que no son un nombre aunque vengan después de un disparador.
const NOT_NAMES = new Set(
  `
lunes martes miercoles jueves viernes sabado domingo enero febrero marzo abril mayo junio julio
agosto septiembre octubre noviembre diciembre el la los las un una muy excelente buen buena bueno
todo todos nada cartio corrientes argentina dios gracias hola mil
`
    .split(/\s+/u)
    .filter(Boolean),
);

export const isNotAName = (word: string) => NOT_NAMES.has(fold(word));
