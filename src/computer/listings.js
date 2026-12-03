// What is for sale on the marketplace at the bottom of the hidden folders on the teacher's
// computer. THIS IS THE FILE TO EDIT to change the shop: every listing is one entry below, with
// its price (in dollars) and its name and description in English, Spanish and French. A language
// that is left out falls back to the English. Nothing here is real, and nothing here is for sale.
//
// (The rest of the shop's words, the buttons and so on, are with the game's other text in
// src/strings.js, under `computer.market`.)

/** @typedef {{name: string, blurb: string}} ListingText */
/** @typedef {{id: string, price: number, icon: string, en: ListingText, es?: ListingText, fr?: ListingText}} Listing */

/** @type {Listing[]} */
export const LISTINGS = [
  {
    id: 'answers', price: 40, icon: '📝',
    en: { name: 'Answer key to Friday’s pop quiz', blurb: 'Every answer, guaranteed. The quiz was cancelled in October. No refunds.' },
    es: { name: 'Respuestas del examen sorpresa del viernes', blurb: 'Todas las respuestas, garantizadas. El examen se canceló en octubre. No se admiten devoluciones.' },
    fr: { name: 'Corrigé de l’interro surprise de vendredi', blurb: 'Toutes les réponses, garanties. L’interro a été annulée en octobre. Ni repris ni échangé.' },
  },
  {
    id: 'hallpass', price: 15, icon: '🎫',
    en: { name: 'Forged hall pass (lifetime)', blurb: 'Signed by a principal. Not your principal. Not a principal of any school that exists.' },
    es: { name: 'Pase de pasillo falsificado (vitalicio)', blurb: 'Firmado por un director. No el tuyo. Ni el de ningún colegio que exista.' },
    fr: { name: 'Faux mot de sortie (à vie)', blurb: 'Signé par un principal. Pas le vôtre. Ni celui d’aucun collège existant.' },
  },
  {
    id: 'kidney', price: 9000, icon: '🫘',
    en: { name: 'One (1) kidney', blurb: 'Bean. It is a kidney bean. The photo was misleading and we have apologised to nobody.' },
    es: { name: 'Un (1) riñón', blurb: 'Es una alubia. Una alubia riñón. La foto engañaba y no le hemos pedido perdón a nadie.' },
    fr: { name: 'Un (1) rein', blurb: 'C’est un haricot. Un haricot rouge. La photo était trompeuse et nous ne nous sommes excusés auprès de personne.' },
  },
  {
    id: 'identity', price: 250, icon: '🪪',
    en: { name: 'A brand new identity', blurb: 'You are now Gary. Gary owes eleven library books. This is your problem now, Gary.' },
    es: { name: 'Una identidad nueva', blurb: 'Ahora eres Paco. Paco debe once libros a la biblioteca. Ahora es problema tuyo, Paco.' },
    fr: { name: 'Une identité toute neuve', blurb: 'Vous êtes désormais Gérard. Gérard doit onze livres à la bibliothèque. C’est votre problème maintenant, Gérard.' },
  },
  {
    id: 'stapler', price: 66, icon: '📎',
    en: { name: 'Haunted stapler', blurb: 'Staples by itself, mostly at night. Do not make eye contact. Staples not included.' },
    es: { name: 'Grapadora embrujada', blurb: 'Grapa sola, sobre todo de noche. No la mires a los ojos. Grapas no incluidas.' },
    fr: { name: 'Agrafeuse hantée', blurb: 'Agrafe toute seule, surtout la nuit. Ne la regardez pas dans les yeux. Agrafes non fournies.' },
  },
  {
    id: 'chalkdust', price: 120, icon: '🧂',
    en: { name: 'Unmarked bag of white powder', blurb: 'It is chalk dust. It has always been chalk dust. Why does everybody keep asking.' },
    es: { name: 'Bolsa sin etiqueta de polvo blanco', blurb: 'Es polvo de tiza. Siempre ha sido polvo de tiza. No sé por qué todo el mundo pregunta.' },
    fr: { name: 'Sachet de poudre blanche sans étiquette', blurb: 'C’est de la poussière de craie. Ça a toujours été de la poussière de craie. Arrêtez de demander.' },
  },
  {
    id: 'meatloaf', price: 500, icon: '🍖',
    en: { name: 'The cafeteria meatloaf recipe', blurb: 'Classified. Three people have read it. Two of them still eat lunch.' },
    es: { name: 'La receta del pastel de carne del comedor', blurb: 'Clasificada. La han leído tres personas. Dos siguen comiendo en el comedor.' },
    fr: { name: 'La recette du pain de viande de la cantine', blurb: 'Classée secret défense. Trois personnes l’ont lue. Deux mangent encore à la cantine.' },
  },
  {
    id: 'hitman', price: 75, icon: '🕶️',
    en: { name: 'Hitman (homework only)', blurb: 'He takes care of fractions. He does not ask questions. He also does not show his working.' },
    es: { name: 'Sicario (solo deberes)', blurb: 'Se encarga de las fracciones. No hace preguntas. Tampoco muestra las operaciones.' },
    fr: { name: 'Tueur à gages (devoirs uniquement)', blurb: 'Il s’occupe des fractions. Il ne pose pas de questions. Il ne détaille pas non plus ses calculs.' },
  },
  {
    id: 'goldstars', price: 20, icon: '⭐',
    en: { name: 'Counterfeit gold stars (roll of 500)', blurb: 'Cannot be told from real approval. Experts have tried. Their mothers were very proud.' },
    es: { name: 'Estrellas doradas falsas (rollo de 500)', blurb: 'Imposibles de distinguir de la aprobación de verdad. Los expertos lo han intentado. Sus madres estaban muy orgullosas.' },
    fr: { name: 'Fausses étoiles dorées (rouleau de 500)', blurb: 'Impossibles à distinguer d’une vraie approbation. Des experts ont essayé. Leurs mères étaient très fières.' },
  },
  {
    id: 'history', price: 300, icon: '🕳️',
    en: { name: 'The principal’s search history', blurb: 'Four hundred pages. It is all “how deep can a pit legally be”.' },
    es: { name: 'El historial de búsquedas del director', blurb: 'Cuatrocientas páginas. Todas dicen «qué profundidad puede tener legalmente un foso».' },
    fr: { name: 'L’historique de recherche du principal', blurb: 'Quatre cents pages. Uniquement « quelle profondeur légale pour une fosse ».' },
  },
  {
    id: 'codes', price: 1000000, icon: '🌋',
    en: { name: 'Launch codes', blurb: 'For the science fair volcano. Baking soda sold separately. Stand well back.' },
    es: { name: 'Códigos de lanzamiento', blurb: 'Para el volcán de la feria de ciencias. El bicarbonato se vende aparte. Aléjate bastante.' },
    fr: { name: 'Codes de lancement', blurb: 'Pour le volcan de l’expo-sciences. Bicarbonate vendu séparément. Reculez bien.' },
  },
  {
    id: 'wifi', price: 40, icon: '📶',
    en: { name: 'The teachers’ lounge Wi-Fi password', blurb: 'It is “password”. You have now read it for free. That will still be forty dollars.' },
    es: { name: 'La contraseña del wifi de la sala de profesores', blurb: 'Es «contraseña». Ya la has leído gratis. Siguen siendo cuarenta dólares.' },
    fr: { name: 'Le mot de passe du wifi de la salle des profs', blurb: 'C’est « motdepasse ». Vous venez de le lire gratuitement. Ça fera quand même quarante dollars.' },
  },
  {
    id: 'box', price: 13, icon: '📦',
    en: { name: 'Mystery box', blurb: 'It is ticking. It is probably a clock. Clocks tick. Free shipping, and we will not be saying where from.' },
    es: { name: 'Caja misteriosa', blurb: 'Hace tictac. Seguramente es un reloj. Los relojes hacen tictac. Envío gratis, y no diremos desde dónde.' },
    fr: { name: 'Boîte mystère', blurb: 'Elle fait tic-tac. C’est sans doute une horloge. Les horloges font tic-tac. Livraison gratuite, on ne dira pas d’où.' },
  },
  {
    id: 'moustache', price: 35, icon: '🥸',
    en: { name: 'Substitute Teacher Starter Kit', blurb: 'One false moustache, one diploma (blank), one mug that says “WORLD’S OKAYEST”. You already own this.' },
    es: { name: 'Kit de iniciación del profesor sustituto', blurb: 'Un bigote postizo, un diploma (en blanco) y una taza que dice «EL PROFE MÁS PASABLE DEL MUNDO». Ya lo tienes.' },
    fr: { name: 'Kit de démarrage du remplaçant', blurb: 'Une fausse moustache, un diplôme (vierge), un mug « PROF À PEU PRÈS CORRECT ». Vous l’avez déjà.' },
  },
  {
    id: 'textbook', price: 180, icon: '📕',
    en: { name: 'Black-market textbook', blurb: 'All the answers are in the back. All of them are wrong. So it is the same as the real one, at twice the price.' },
    es: { name: 'Libro de texto del mercado negro', blurb: 'Todas las respuestas están al final. Todas están mal. O sea, igual que el de verdad, al doble de precio.' },
    fr: { name: 'Manuel scolaire du marché noir', blurb: 'Toutes les réponses sont à la fin. Toutes fausses. Donc comme le vrai, mais deux fois plus cher.' },
  },
  {
    id: 'autograph', price: 3, icon: '✍️',
    en: { name: 'Autograph of You-Know-Who', blurb: 'Three letters, all the same. The seller will not say the name out loud, and neither should you.' },
    es: { name: 'Autógrafo de Ya-Sabes-Quién', blurb: 'Tres letras, todas iguales. El vendedor no dice el nombre en voz alta, y tú tampoco deberías.' },
    fr: { name: 'Autographe de Vous-Savez-Qui', blurb: 'Trois lettres, toutes pareilles. Le vendeur refuse de dire le nom à voix haute, et vous devriez faire pareil.' },
  },
  {
    id: 'pet', price: 800, icon: '🥚',
    en: { name: 'Egg (class pet, unhatched)', blurb: 'Keep warm. Do not feed. If it has already hatched, we were never here.' },
    es: { name: 'Huevo (mascota de la clase, sin eclosionar)', blurb: 'Mantener caliente. No dar de comer. Si ya ha eclosionado, nosotros nunca estuvimos aquí.' },
    fr: { name: 'Œuf (mascotte de la classe, non éclos)', blurb: 'À garder au chaud. Ne pas nourrir. S’il a déjà éclos, nous ne sommes jamais venus.' },
  },
  {
    id: 'time', price: 5, icon: '⏰',
    en: { name: 'Five extra minutes of recess', blurb: 'Stolen from a Tuesday. Slightly used. Tastes faintly of gravel.' },
    es: { name: 'Cinco minutos extra de recreo', blurb: 'Robados a un martes. Ligeramente usados. Saben un poco a grava.' },
    fr: { name: 'Cinq minutes de récré en plus', blurb: 'Volées à un mardi. Légèrement usagées. Petit goût de gravier.' },
  },
];

// What happens when the "buy" button is pressed: one of these, in turn. Nothing is ever bought.
/** @type {{en: string, es: string, fr: string}[]} */
export const OUTCOMES = [
  {
    en: 'Payment declined. That is a library card. It is also overdue.',
    es: 'Pago rechazado. Eso es un carné de biblioteca. Y además está caducado.',
    fr: 'Paiement refusé. Ceci est une carte de bibliothèque. Et elle est périmée.',
  },
  {
    en: 'Order received! Estimated delivery: six to eight business semesters.',
    es: '¡Pedido recibido! Entrega estimada: de seis a ocho semestres hábiles.',
    fr: 'Commande reçue ! Livraison estimée : six à huit semestres ouvrés.',
  },
  {
    en: 'Thank you for your purchase. The school district’s IT department has been notified. So has your mother.',
    es: 'Gracias por tu compra. Se ha avisado al departamento de informática del distrito escolar. Y a tu madre.',
    fr: 'Merci pour votre achat. Le service informatique du rectorat a été prévenu. Votre mère aussi.',
  },
  {
    en: 'Checkout failed: this computer’s only saved payment method is “IOU, signed Mr. Higgins”.',
    es: 'Error en el pago: el único método de pago guardado en este ordenador es «Te lo debo, firmado: Sr. Higgins».',
    fr: 'Échec du paiement : le seul moyen de paiement enregistré sur cet ordinateur est « Je vous le dois, signé M. Higgins ».',
  },
  {
    en: 'The seller has reviewed your order and would like you to know that you are a substitute teacher. Order cancelled.',
    es: 'El vendedor ha revisado tu pedido y quiere que sepas que eres profesor sustituto. Pedido cancelado.',
    fr: 'Le vendeur a examiné votre commande et tient à vous rappeler que vous êtes remplaçant. Commande annulée.',
  },
  {
    en: 'Success! Your items have been delivered to the principal’s office. He is opening them now.',
    es: '¡Hecho! Tus artículos se han entregado en el despacho del director. Los está abriendo ahora mismo.',
    fr: 'C’est fait ! Vos articles ont été livrés au bureau du principal. Il est en train de les ouvrir.',
  },
];

/**
 * A listing's words in a language (English where that language has none).
 * @param {Listing} listing
 * @param {string} language 'en', 'es', 'fr'...
 * @returns {ListingText}
 */
export function listingText(listing, language) {
  return (language === 'es' ? listing.es : language === 'fr' ? listing.fr : null) || listing.en;
}

/** An outcome's words in a language. @param {{en: string, es: string, fr: string}} outcome @param {string} language */
export function outcomeText(outcome, language) {
  return language === 'es' ? outcome.es : language === 'fr' ? outcome.fr : outcome.en;
}
