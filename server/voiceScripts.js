/**
 * How the Listen voice performs each story.
 *
 * A script is the story's own words with Eleven v4 delivery cues in [brackets]
 * and a few ellipses for breath. The words are never changed: a script is only
 * used when its words, cues set aside, are exactly the story's words. Edit a
 * story and its script stops matching, so the reading falls back to the
 * automatic direction below until the script is updated (or a custom one is
 * written in the admin).
 */

/** Cue at the top of every reading that has no script of its own. */
const AUTO_OPENING = '[warm, cheerful, welcoming storyteller, smiling]';
const AUTO_BETWEEN = '[short pause]';

const EN = [
  // Cascade, Meet
  `[warm, cheerful, welcoming, smiling] Cascade is a bright-eyed penguin who sees what hurried explorers miss: [softer, full of wonder] a bubble caught in clear ice… a ripple held still… a reflection that shimmers like a secret window.

[short pause] [fond, storytelling] Cascade remembers the first Winter Keeper asking how a single drop could become a castle. [slower, thoughtful] The answer came slowly: one icicle joined to another, shaped by cold and careful hands.

[short pause] [gently encouraging] With Water, pause and look into the ice. [delighted, quietly excited] The smallest detail may hold the biggest wonder.`,

  // Cascade, Discover
  `[bright, curious, welcoming] Every Ice Castle begins and ends with Water. In the beginning, water changes its shape with temperature: [playful, light] it flows, freezes, and catches light. [proud, building energy] Ice Castles artisans grow and place icicles, fusing them into walls, arches, tunnels, and towers.

[short pause] [softer, inviting] Look closely and you may spot bubbles, layered textures, or blue light inside the ice. Each detail records a meeting of water, cold, time, and light. [a little wistful] In the spring water changes its shape again, returning to the landscape around it.

[short pause] [warm, smiling] Cascade invites you to notice how a single frozen detail belongs to a much larger, fleeting creation.`,

  // Granite, Meet
  `[warm, cheerful, welcoming] Granite is a big-hearted moose [affectionate chuckle] with the memory of an old trail and the patience of a builder. [steady, confiding] He knows the castle begins before the first icicle is placed: with a place to build, a plan for people to move through it, and close attention to the ground beneath everyone’s boots.

[short pause] [playful, a little secretive] Granite leaves clues for explorers who look steadily. [encouraging, smiling] With Earth, notice what supports the magic, not only what sparkles above it.`,

  // Granite, Discover
  `[friendly, curious, upbeat] Every build begins with a site and a plan. [brisk, interested] Builders consider the ground, drainage, water and guest flow, access, safety, snow, and the way weather may change the work. [lightly amused] Conditions keep shifting: ice can grow, surfaces can wear, and a warm spell can alter the schedule. [short pause] [admiring] The craft is to work with the site and the season. [warm, proud] Granite stands for the planning and practical care that help a beautiful place welcome guests.`,

  // Ember, Meet
  `[excited, cheerful, welcoming] Ember is a dragon who belongs in the snow! [dreamy, delighted] He loves the moment blue ice turns gold and lantern light dances across a frozen wall. [mischievously] Bold and a little mischievous, Ember knows fire and ice can share a story without one conquering the other.

[short pause] [warmer, heartfelt] He also honors the creative fire in the hearts of Ice Castles artisans: the imagination and purpose that help keep them warm in spirit through the coldest nights as they shape the castle. [playful, leaning in] Watch closely; Ember’s clues flicker and change.`,

  // Ember, Discover
  `[bright, intrigued, welcoming] Fire does not have to mean a flame inside the castle. [building wonder] Here, light changes how guests see ice: it reveals color, bubbles, shadows, and texture that daylight may hide. [warm, proud] Ember also celebrates the creative fire artisans carry as they bring the castle to life. Their imagination and purpose keep them warm in spirit through the coldest nights.

[short pause] [thoughtful, lighter] Temperature matters too; cold helps water freeze, while warmth can change or limit the build. [hushed, a little magical] After dark, the same passage can feel like a different place.

[short pause] [smiling, encouraging] Ember asks explorers to notice how contrast brings the frozen world to life.`,

  // Summit, Meet
  `[cheerful, breezy, welcoming] Summit is a friendly Yeti who lives where the wind has room to play! [listening, lighter] He listens for flags snapping, snow skimming across open ground, [softly] and the hush that follows a gust. [playful, teasing] His clues may be overhead… or around the next bend.

[short pause] [warm, thoughtful] Summit knows that curiosity moves like the wind: it carries you toward something you had not noticed yet. [uplifting, excited] With Air, lift your eyes and follow what the wind sets in motion.`,

  // Summit, Discover
  `[light, curious, friendly] Air is invisible, but winter shows where it travels. [playful] Watch a flag flutter, snow drift, or warm breath appear in the cold. [explaining, steady] Cold air helps water freeze and new ice grow; wind and changing temperatures also shape when and how builders can work. [admiring, building] When the structure is ready, artisans carve details that give the Ice Castle its final character.

[short pause] [warm, smiling] Summit invites you to read the signs of something you cannot see by noticing what it moves.`,

  // Aurora, Meet
  `[warm, glowing, welcoming] Aurora is the Guardian of Spirit, the spark of wonder that connects the elements and everyone who visits. [delighted, tender] She notices a first brave slide, [little laugh] a family photo that will be retold, [softer, slower] and the quiet moment when someone stops to take in the ice.

[short pause] [gentle, heartfelt] Aurora knows the castle will change with the season. [warm, smiling] What lasts is the fond memories people carry with them.`,

  // Aurora, Discover
  `[warm, welcoming, thoughtful] An Ice Castle changes with the season. Cold nights, warm days, snowfall, and the movement of guests shape it, so each season is different. [building, heartfelt] Water, Earth, Fire, and Air shape the frozen structure; [bright, joyful] Spirit is the curiosity, courage, laughter, and connection people bring to the experience.

[short pause] [clear, friendly, explaining] Aurora’s station uses colored buttons and lanterns. Your phone shows which buttons to press; the station answers with lanterns; you enter that lantern order. [lightly reassuring] The phone and station share the same mapping table — they do not connect over the network.

[short pause] [gentle, tender] Aurora reminds us that wonder can continue as a memory, shared long after the ice has changed.`,

  // Builder’s Monument, Meet
  `[warm, cheerful, storytelling] Ice Castles began with a father trying to give his six children a winter adventure. [dramatic, hushed] One wintery night, a fierce storm engulfed Alpine, Utah. [softer, peaceful] In the still of the morning, Brent Christensen was standing at his kitchen window when he noticed newly formed icicles covering his children’s playground, [full of wonder] sparkling in the early morning sunlight. [excited] Inspired, Brent Christensen built an ice playground in his yard. [delighted, smiling] The children called it an ‘ice castle,’ and neighborhood families soon came to explore.

[short pause] [building pride] That small family creation grew into a winter attraction built anew each season. [excited, welcoming] Today, more than 50 Ice Castles have risen across North America and millions of guests just like you have discovered the magic of Ice Castles!

[short pause] [warm, grateful] The Builder’s Monument honors the passionate winter artisans who turn a simple idea into a place guests can enter, explore, and make lasting memories. [friendly, light] This stop is optional and does not affect becoming a Winter Keeper.`,

  // Builder’s Monument, Discover
  `[friendly, curious, upbeat] An Ice Castle is assembled through many careful steps. Teams plan around the site and the weather. [building energy] Icicles are grown, harvested, and carried up and into the structure, where ice artisans place them one by one to shape walls, arches, tunnels, and towers. [lighter] Water is misted over the structure to help the ice fuse and grow.

[short pause] [warm, admiring] Then the team keeps tending it: checking conditions, adding ice, shaping spaces, and caring for guest routes as the castle changes. The work calls for coordination, patience, physical skill, and constant attention to winter.

[short pause] [softer, full of wonder] The finished walls may look like a single frozen wonder, [inviting, smiling] but look closely and you can see the individual icicles and layers that make it.`,
];

const FR = [
  // Cascade, Rencontre
  `[warm, cheerful, welcoming, smiling] Cascade est un pingouin au regard vif qui voit ce que les explorateurs pressés manquent : [softer, full of wonder] une bulle prise dans la glace claire… une ride figée… un reflet qui brille comme une fenêtre secrète.

[short pause] [fond, storytelling] Cascade se souvient du premier Gardien de l’hiver demandant comment une seule goutte pouvait devenir un château. [slower, thoughtful] La réponse est venue lentement : un glaçon joint à un autre, façonné par le froid et des mains attentives.

[short pause] [gently encouraging] Avec l’Eau, arrêtez-vous et regardez dans la glace. [delighted, quietly excited] Le plus petit détail peut cacher la plus grande merveille.`,

  // Cascade, Découvrir
  `[bright, curious, welcoming] Chaque château de glace commence et finit avec l’Eau. Au début, l’eau change de forme avec la température : [playful, light] elle coule, gèle et attrape la lumière. [proud, building energy] Les artisans d’Ice Castles font pousser des glaçons et les placent, jusqu’à les fondre en murs, en arches, en tunnels et en tours.

[short pause] [softer, inviting] Regardez de près : vous verrez peut-être des bulles, des couches, ou une lumière bleue dans la glace. Chaque détail garde la rencontre de l’eau, du froid, du temps et de la lumière. [a little wistful] Au printemps, l’eau change encore de forme et retourne au paysage autour d’elle.

[short pause] [warm, smiling] Cascade vous invite à voir comment un seul détail gelé appartient à une création beaucoup plus grande, et passagère.`,

  // Granite, Rencontre
  `[warm, cheerful, welcoming] Granite est un orignal au grand cœur, [affectionate chuckle] avec la mémoire d’un vieux sentier et la patience d’un bâtisseur. [steady, confiding] Il sait que le château commence avant le premier glaçon : par un lieu où bâtir, un plan pour que les personnes puissent y circuler, et une attention au sol sous les bottes de tout le monde.

[short pause] [playful, a little secretive] Granite laisse des indices à ceux qui regardent avec calme. [encouraging, smiling] Avec la Terre, remarquez ce qui porte la magie, pas seulement ce qui brille au-dessus.`,

  // Granite, Découvrir
  `[friendly, curious, upbeat] Chaque construction commence par un site et un plan. [brisk, interested] Les bâtisseurs pensent au sol, au drainage, à l’eau, au déplacement des visiteurs, à l’accès, à la sécurité, à la neige, et à la façon dont la météo peut changer le travail. [lightly amused] Les conditions changent sans cesse : la glace peut pousser, les surfaces s’user, et un redoux peut changer l’horaire. [short pause] [admiring] Le métier, c’est de travailler avec le lieu et la saison. [warm, proud] Granite représente la planification et le soin concret qui permettent à un bel endroit d’accueillir les visiteurs.`,

  // Ember, Rencontre
  `[excited, cheerful, welcoming] Ember est un dragon qui a sa place dans la neige ! [dreamy, delighted] Il aime le moment où la glace bleue devient or et où la lumière des lanternes danse sur un mur gelé. [mischievously] Audacieux et un peu espiègle, Ember sait que le feu et la glace peuvent partager une histoire sans que l’un l’emporte sur l’autre.

[short pause] [warmer, heartfelt] Il honore aussi le feu créatif dans le cœur des artisans d’Ice Castles : l’imagination et la détermination qui les gardent chauds d’esprit pendant les nuits les plus froides, pendant qu’ils façonnent le château. [playful, leaning in] Regardez bien : les indices d’Ember vacillent et changent.`,

  // Ember, Découvrir
  `[bright, intrigued, welcoming] Le feu n’a pas besoin d’être une flamme dans le château. [building wonder] Ici, la lumière change la façon de voir la glace : elle révèle les couleurs, les bulles, les ombres et la texture que le jour peut cacher. [warm, proud] Ember célèbre aussi le feu créatif que les artisans portent en donnant vie au château. Leur imagination et leur détermination les gardent chauds d’esprit pendant les nuits les plus froides.

[short pause] [thoughtful, lighter] La température compte aussi. Le froid aide l’eau à geler, tandis que la chaleur peut changer ou limiter la construction. [hushed, a little magical] Après la tombée du jour, le même passage peut avoir l’apparence d’un autre lieu.

[short pause] [smiling, encouraging] Ember demande aux explorateurs de remarquer comment le contraste donne vie au monde gelé.`,

  // Summit, Rencontre
  `[cheerful, breezy, welcoming] Summit est un yéti amical qui vit là où le vent a de la place pour jouer ! [listening, lighter] Il écoute les drapeaux qui claquent, la neige qui file sur le sol ouvert, [softly] et le silence qui suit une rafale. [playful, teasing] Ses indices peuvent être au-dessus de vous… ou au prochain tournant.

[short pause] [warm, thoughtful] Summit sait que la curiosité se déplace comme le vent : elle vous mène vers quelque chose que vous n’aviez pas encore remarqué. [uplifting, excited] Avec l’Air, levez les yeux et suivez ce que le vent met en mouvement.`,

  // Summit, Découvrir
  `[light, curious, friendly] L’air est invisible, mais l’hiver montre où il passe. [playful] Regardez un drapeau flotter, la neige glisser, ou une buée chaude apparaître dans le froid. [explaining, steady] L’air froid aide l’eau à geler et la nouvelle glace à pousser. Le vent et les changements de température décident aussi quand et comment les bâtisseurs peuvent travailler. [admiring, building] Quand la structure est prête, les artisans sculptent les détails qui donnent au château son caractère final.

[short pause] [warm, smiling] Summit vous invite à lire les signes de quelque chose que vous ne pouvez pas voir, en remarquant ce qu’il déplace.`,

  // Aurora, Rencontre
  `[warm, glowing, welcoming] Aurora est la Gardienne de l’Esprit, l’étincelle d’émerveillement qui relie les éléments et toutes les personnes qui visitent. [delighted, tender] Elle remarque une première glissade courageuse, [little laugh] une photo de famille qu’on racontera, [softer, slower] et le moment tranquille où quelqu’un s’arrête pour regarder la glace.

[short pause] [gentle, heartfelt] Aurora sait que le château changera avec la saison. [warm, smiling] Ce qui reste, ce sont les bons souvenirs que les gens emportent.`,

  // Aurora, Découvrir
  `[warm, welcoming, thoughtful] Un château de glace change avec la saison. Les nuits froides, les jours doux, la neige et le passage des visiteurs le façonnent, alors chaque saison est différente. [building, heartfelt] L’Eau, la Terre, le Feu et l’Air forment la structure gelée. [bright, joyful] L’Esprit, c’est la curiosité, le courage, le rire et le lien que les gens apportent.

[short pause] [clear, friendly, explaining] La station d’Aurora utilise des boutons de couleur et des lanternes. Votre téléphone montre quels boutons presser. La station répond avec les lanternes. Vous entrez cet ordre de lanternes. [lightly reassuring] Le téléphone et la station partagent le même tableau — ils ne se connectent pas par le réseau.

[short pause] [gentle, tender] Aurora nous rappelle que l’émerveillement peut continuer comme un souvenir, partagé longtemps après que la glace a changé.`,

  // Monument des bâtisseurs, Rencontre
  `[warm, cheerful, storytelling] Ice Castles a commencé avec un père qui voulait offrir une aventure d’hiver à ses six enfants. [dramatic, hushed] Par une nuit d’hiver, une grosse tempête a recouvert Alpine, en Utah. [softer, peaceful] Au calme du matin, Brent Christensen était à la fenêtre de sa cuisine quand il a vu de nouveaux glaçons couvrir le terrain de jeu de ses enfants, [full of wonder] brillants dans le soleil du matin. [excited] Inspiré, il a bâti un terrain de jeu de glace dans sa cour. [delighted, smiling] Les enfants l’ont appelé un « ice castle », et les familles du quartier sont venues l’explorer.

[short pause] [building pride] Cette petite création familiale est devenue une attraction d’hiver reconstruite chaque saison. [excited, welcoming] Aujourd’hui, plus de 50 châteaux de glace ont été construits en Amérique du Nord, et des millions de visiteurs comme vous ont découvert la magie d’Ice Castles !

[short pause] [warm, grateful] Le Monument des bâtisseurs honore les artisans de l’hiver qui transforment une idée simple en un lieu où l’on peut entrer, explorer et garder des souvenirs. [friendly, light] Cet arrêt est facultatif et ne change rien au titre de Gardien de l’hiver.`,

  // Monument des bâtisseurs, Découvrir
  `[friendly, curious, upbeat] Un château de glace s’assemble en beaucoup d’étapes attentives. Les équipes planifient selon le site et la météo. [building energy] On fait pousser les glaçons, on les récolte, on les monte dans la structure, et les artisans de la glace les placent un par un pour former des murs, des arches, des tunnels et des tours. [lighter] On vaporise de l’eau pour aider la glace à se souder et à pousser.

[short pause] [warm, admiring] Ensuite, l’équipe continue d’en prendre soin : vérifier les conditions, ajouter de la glace, façonner les espaces et veiller aux parcours des visiteurs pendant que le château change. Le travail demande de la coordination, de la patience, de l’habileté physique et une attention constante à l’hiver.

[short pause] [softer, full of wonder] Les murs finis peuvent ressembler à une seule merveille gelée, [inviting, smiling] mais de près on peut voir les glaçons et les couches qui les composent.`,
];

/** The story's words alone: no cues, no punctuation, one space, lower case. */
function wordsOf(text) {
  return String(text || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.join(' ') || '';
}

const BY_WORDS = new Map([...EN, ...FR].map((script) => [wordsOf(script), script]));

/** A plain reading, directed: a warm opening cue and a breath between paragraphs. */
function autoScript(text) {
  const paragraphs = String(text || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (!paragraphs.length) return '';
  return `${AUTO_OPENING} ${paragraphs.join(`\n\n${AUTO_BETWEEN} `)}`;
}

/** The built-in script for these exact words, or null. */
function writtenScriptFor(text) {
  return BY_WORDS.get(wordsOf(text)) || null;
}

/** What the voice reads for a story: its written script, or the automatic direction. */
function scriptFor(text) {
  return writtenScriptFor(text) || autoScript(text);
}

/** True when a script says exactly the story's words, cues aside. */
function sameWords(script, text) {
  return wordsOf(script) === wordsOf(text);
}

module.exports = { scriptFor, writtenScriptFor, autoScript, sameWords, wordsOf, SCRIPTS: [...EN, ...FR] };
