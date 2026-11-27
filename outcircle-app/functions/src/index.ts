/**
 * functions/src/index.ts
 * Entry point — esporta tutte le Cloud Functions del progetto
 *
 * NOTA: Con moduleResolution "NodeNext" le importazioni locali
 * devono usare estensione .js (anche se il file sorgente è .ts)
 */

export { generateStopDescription } from "./generateStopDescription.js";
export { generateItinerary }       from "./generateItinerary.js";

// export { getPlacePhoto } from "./getPlacePhoto.js";
