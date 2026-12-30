import { allowed, screenOf, SETTINGS } from './navigation'
import type { Person } from './session'

export interface GuideStep {
  title: string
  text: string
  /** Screen to open first. */
  at?: string
  /** `data-guide` of what to point at, first found first. None: the message stands alone. */
  target?: string[]
}

/** Shown at the first sign-in. Only speaks of what this person may do. */
export function tour({ fullName, can, has }: Pick<Person, 'fullName' | 'can' | 'has'>): GuideStep[] {
  const steps: (GuideStep | false)[] = [
    {
      title: `Bienvenue, ${fullName.split(' ')[0]}`,
      text: "Une minute pour voir où se trouve l'essentiel. Vous pourrez revoir cette visite quand vous voulez, dans « Aide »."
    },
    {
      at: '/', target: ['menu'], title: 'Tout part de ce menu',
      text: can('sales.create')
        ? 'Le bouton doré ouvre une vente. En dessous, tout le reste, rangé par sujet. La pastille dorée, sur le bord, réduit le menu à ses icônes.'
        : 'Tout est rangé par sujet, en commençant par chaque jour. La pastille dorée, sur le bord, réduit le menu à ses icônes.'
    },
    can('products.manage') && {
      at: '/parfums', target: ['add-perfume'], title: 'Commencez par vos parfums',
      text: can('stock.create')
        ? "Un nom, un prix, la quantité que vous avez : il peut être vendu. Plus tard, « Changer le stock », sur sa ligne, quand vous en recevez."
        : 'Le nom et le prix de chaque volume. Le parfum peut être vendu dès que son stock est enregistré.'
    },
    can('sales.create') && {
      at: '/vente', target: ['catalogue'], title: 'Pour vendre, cliquez sur un volume',
      text: 'Chaque parfum montre ses volumes et leurs prix. Un clic met le flacon dans le panier.'
    },
    can('sales.create') && {
      at: '/vente', target: ['cart'], title: 'Puis encaissez',
      text: can('customers.view')
        ? `Choisissez le client ${has('loyalty') ? 'pour faire avancer sa fidélité' : 'si vous le connaissez'}, puis encaissez. La monnaie à rendre est calculée pour vous.`
        : 'Vérifiez le panier, puis encaissez. La monnaie à rendre est calculée pour vous.'
    },
    can('cash.manage') && {
      at: '/caisse', target: ['cash'], title: 'La caisse, matin et soir',
      text: can('finance.view')
        ? "Le matin, comptez les espèces du tiroir et ouvrez. Le soir, comptez de nouveau : l'écart s'affiche."
        : 'Le matin, comptez les espèces du tiroir et ouvrez. Le soir, comptez de nouveau et fermez.'
    },
    can('finance.view') && has('finance') && {
      at: '/finances', target: ['finance-result'], title: 'Ce que vous gagnez',
      text: 'Le bénéfice se calcule à partir de vos ventes, de ce que vos parfums vous coûtent et de vos dépenses.'
    },
    allowed(SETTINGS, { can, has }).length > 0 && {
      at: '/', target: ['settings'], title: 'Les réglages, une fois pour toutes',
      text: can('settings.manage')
        ? 'Les règles de la boutique, vos employés et les sauvegardes. Dans « Fonctions », désactivez ce qui ne vous sert pas.'
        : 'Les règles de la boutique, les comptes de vos employés et les sauvegardes sont ici.'
    },
    {
      at: '/', target: ['next-step', 'help'], title: 'À vous de jouer',
      text: can('products.manage')
        ? "L'accueil indique toujours la prochaine chose à faire. Un doute sur un écran ? « Aide » vous l'explique."
        : "Un doute sur un écran ? « Aide », dans le menu, vous l'explique."
    }
  ]
  return steps.filter((step) => step !== false)
}

/** Explanations of one screen, on request. What is not on the screen is left out. */
const SCREENS: Record<string, GuideStep[]> = {
  '/': [
    { target: ['next-step'], title: 'La prochaine étape', text: 'Ce qui manque encore pour vendre. Chaque étape ouvre directement le bon écran.' },
    { target: ['figures'], title: 'Vos chiffres', text: "Les ventes d'aujourd'hui et de la période choisie en haut à droite, les clients et le stock à surveiller." },
    { target: ['later'], title: 'Quand vous aurez le temps', text: "Rien d'obligatoire ici : ces réglages rendent l'application plus utile." }
  ],
  '/vente': [
    { target: ['search'], title: 'Trouver un parfum', text: 'Tapez une partie du nom. Vos catégories, si vous en avez, filtrent la liste juste en dessous.' },
    { target: ['catalogue'], title: 'Choisir un volume', text: 'Un clic met un flacon dans le panier, un deuxième clic en met un autre. Un volume épuisé ne peut pas être choisi.' },
    { target: ['customer'], title: 'Le client, si vous le connaissez', text: "Facultatif. L'achat s'ajoute à sa fiche, et à sa fidélité si vous en avez une." },
    { target: ['cart'], title: 'Le panier', text: "Changez les quantités, accordez une remise si vous y avez droit, puis encaissez. Rien n'est enregistré avant." }
  ],
  '/ventes': [
    { target: ['sales-list'], title: 'Toutes les ventes', text: "Rangées par jour. Cliquez sur une vente pour la revoir, réimprimer son reçu ou la rembourser si vous y avez droit." }
  ],
  '/caisse': [
    { target: ['cash'], title: 'Le tiroir', text: 'Ouvrez la caisse avec les espèces comptées le matin. « Compter et fermer » apparaît en haut dès qu\'elle est ouverte.' },
    { target: ['cash-history'], title: 'Les comptages passés', text: 'Chaque journée, avec ce qui était attendu, ce qui a été compté et l\'écart.' }
  ],
  '/boutique': [
    { target: ['boutique'], title: 'Votre boutique en un coup d\'œil', text: 'La bande de couleur dit ce qui reste : verte, il y en a ; orange, il faut en refaire ; rouge, il n\'y en a plus. En dessous, les flacons que ce stock permet encore, si vous ne vendez que ce volume.' }
  ],
  '/parfums': [
    { target: ['add-perfume'], title: 'Ajouter un parfum', text: 'Son nom, ses prix et la quantité que vous avez. Le reste est facultatif.' },
    { target: ['sizes'], title: 'Vos volumes', text: 'Les tailles de flacon que vous vendez : 30, 50, 80 ml ou d\'autres. Elles sont proposées pour tous les parfums.' },
    { target: ['perfume-row'], title: 'Agir sur un parfum', text: '« Changer le stock » pour en ajouter, en retirer ou corriger la quantité. « Modifier » pour son nom et ses prix. La corbeille le supprime.' }
  ],
  '/stock': [
    { target: ['add-supply'], title: 'Facultatif', text: 'Vos concentrés, votre alcool, vos flacons vides, vos boîtes : seulement si vous voulez aussi les compter.' },
    { target: ['prepare'], title: 'Quand vous mélangez', text: 'Notez ce que vous avez utilisé et obtenu : les ingrédients sortent du stock, le parfum y entre.' },
    { target: ['stock-row'], title: 'Agir sur un article', text: '« Changer le stock » pour en ajouter, en retirer ou corriger la quantité. La corbeille le supprime.' }
  ],
  '/clients': [
    { target: ['customers'], title: 'Vos clients', text: 'Tapez un nom ou un numéro, puis cliquez sur la personne. Un client peut aussi être créé pendant une vente.' },
    { target: ['customer-card'], title: 'Sa fiche', text: 'Sa fidélité, comptée jusqu\'au parfum offert, puis ses achats et ses parfums préférés. « Désactiver » garde la fiche sans plus la proposer ; la corbeille la supprime.' }
  ],
  '/fidelite': [
    { target: ['loyalty-rules'], title: 'Vos règles', text: 'Combien de flacons acheter, lesquels comptent, et ce qui est offert. Vous pouvez en créer plusieurs.' },
    { target: ['loyalty-members'], title: 'Où en sont vos clients', text: "Ceux qui approchent d'un parfum offert, et ceux qui peuvent le prendre." }
  ],
  '/finances': [
    { target: ['finance-tabs'], title: 'Trois vues', text: 'Le résultat, vos dépenses, et toutes les opérations une par une.' },
    { target: ['finance-result'], title: 'De la vente au bénéfice', text: "Ce qu'il vous reste, et où part chaque dinar encaissé. S'il manque un coût, le bénéfice n'est pas affiché plutôt que faux." }
  ],
  '/rapports': [
    { target: ['report-tabs'], title: 'Quatre rapports', text: 'Ventes, parfums, clients et stock, sur la période choisie à droite.' },
    { target: ['report-export'], title: 'Les emporter', text: 'En Excel pour calculer, en PDF pour imprimer ou envoyer.' }
  ],
  '/fonctions': [
    { target: ['features'], title: 'Seulement ce qui vous sert', text: 'Désactivez une fonction : elle quitte le menu pour tout le monde. Ses données restent, et reviennent avec elle.' }
  ],
  '/sauvegardes': [
    { target: ['backup-place'], title: 'Une copie ailleurs', text: "Choisissez une clé USB ou un autre disque : si cet ordinateur tombe en panne, vos données restent." },
    { target: ['backup-whatsapp'], title: 'Sur votre téléphone', text: "L'application prépare la copie et ouvre WhatsApp Web sur votre conversation. Vous n'avez plus qu'à y glisser le fichier." },
    { target: ['backup-drop'], title: 'Revenir à une copie', text: 'Déposez ici un fichier de sauvegarde. Vous verrez ce qu\'il contient avant de décider.' }
  ]
}

const isShown = (name: string): boolean => !!document.querySelector(`[data-guide="${name}"]`)?.getClientRects().length

export const hasGuide = (pathname: string): boolean => screenOf(pathname) in SCREENS
export const screenGuide = (pathname: string): GuideStep[] => SCREENS[screenOf(pathname)]?.filter((step) => step.target?.some(isShown)) ?? []
