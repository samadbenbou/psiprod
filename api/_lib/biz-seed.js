// @ts-check
/**
 * Starter "Produits & Services" catalogue, inserted once into an empty biz_items table.
 * Prices are indicative MAD amounts excluding VAT (HT): adjust them in /admin → Produits & Services.
 * Services never deplete stock; products (track_stock) do.
 */

/** @type {Array<{ ref: string, name: string, kind: 'service' | 'product', category: string, unit: string, price: number, description?: string, track_stock?: boolean, stock_initial?: number, stock_min?: number }>} */
export const BIZ_ITEMS_SEED = [
  // Direction artistique & branding
  { ref: 'DA-001', name: 'Direction artistique — concept & moodboard', kind: 'service', category: 'Direction artistique', unit: 'forfait', price: 6000, description: 'Recherche créative, moodboard, pistes graphiques et présentation.' },
  { ref: 'DA-002', name: 'Direction artistique — journée', kind: 'service', category: 'Direction artistique', unit: 'jour', price: 3500 },
  { ref: 'BR-001', name: 'Création de logo & identité visuelle', kind: 'service', category: 'Branding', unit: 'forfait', price: 12000, description: '3 pistes créatives, 2 allers-retours, fichiers sources.' },
  { ref: 'BR-002', name: 'Charte graphique / brand guidelines', kind: 'service', category: 'Branding', unit: 'forfait', price: 15000 },
  { ref: 'BR-003', name: 'Déclinaison papeterie (cartes, en-têtes, signatures)', kind: 'service', category: 'Branding', unit: 'forfait', price: 3500 },
  // UI/UX, web & apps
  { ref: 'UX-001', name: 'Audit UX & wireframes', kind: 'service', category: 'UI/UX & Web', unit: 'forfait', price: 8000 },
  { ref: 'UX-002', name: 'Design UI — écran / page', kind: 'service', category: 'UI/UX & Web', unit: 'unité', price: 1200 },
  { ref: 'WEB-001', name: "Site vitrine (jusqu'à 6 pages)", kind: 'service', category: 'UI/UX & Web', unit: 'forfait', price: 25000, description: 'Design, développement, responsive, SEO de base, mise en ligne.' },
  { ref: 'WEB-002', name: 'Site e-commerce', kind: 'service', category: 'UI/UX & Web', unit: 'forfait', price: 45000 },
  { ref: 'APP-001', name: 'Application mobile iOS / Android — MVP', kind: 'service', category: 'UI/UX & Web', unit: 'forfait', price: 90000 },
  { ref: 'WEB-003', name: 'Maintenance & hébergement web', kind: 'service', category: 'UI/UX & Web', unit: 'mois', price: 1500 },
  // 3D
  { ref: '3D-001', name: 'Modélisation & rendu 3D — image', kind: 'service', category: '3D', unit: 'unité', price: 2500 },
  { ref: '3D-002', name: 'Animation 3D', kind: 'service', category: '3D', unit: 'seconde', price: 600 },
  { ref: '3D-003', name: 'Visualisation architecturale / visite virtuelle', kind: 'service', category: '3D', unit: 'forfait', price: 18000 },
  { ref: '3D-004', name: 'Design de stand en 3D', kind: 'service', category: '3D', unit: 'forfait', price: 9000 },
  // Filming & photography
  { ref: 'VID-001', name: 'Tournage vidéo — demi-journée (équipe + matériel)', kind: 'service', category: 'Tournage & Photo', unit: 'demi-journée', price: 6000 },
  { ref: 'VID-002', name: 'Tournage vidéo — journée (équipe + matériel)', kind: 'service', category: 'Tournage & Photo', unit: 'jour', price: 10000 },
  { ref: 'PH-001', name: 'Shooting photo — journée', kind: 'service', category: 'Tournage & Photo', unit: 'jour', price: 5000 },
  { ref: 'DR-001', name: 'Prise de vue drone', kind: 'service', category: 'Tournage & Photo', unit: 'jour', price: 4500 },
  // Post-production
  { ref: 'PP-001', name: 'Montage vidéo', kind: 'service', category: 'Post-production', unit: 'jour', price: 2500 },
  { ref: 'PP-002', name: 'Étalonnage couleur', kind: 'service', category: 'Post-production', unit: 'forfait', price: 3000 },
  { ref: 'PP-003', name: 'Motion design 2D', kind: 'service', category: 'Post-production', unit: 'seconde', price: 300 },
  { ref: 'PP-004', name: 'Sous-titrage', kind: 'service', category: 'Post-production', unit: 'minute', price: 150 },
  // Music & sound
  { ref: 'SND-001', name: 'Composition musicale originale', kind: 'service', category: 'Musique & Son', unit: 'forfait', price: 8000 },
  { ref: 'SND-002', name: 'Mixage & mastering', kind: 'service', category: 'Musique & Son', unit: 'titre', price: 2500 },
  { ref: 'SND-003', name: 'Voix off', kind: 'service', category: 'Musique & Son', unit: 'forfait', price: 2000 },
  // Events
  { ref: 'EVT-001', name: "Organisation & coordination d'événement", kind: 'service', category: 'Événementiel', unit: 'forfait', price: 20000 },
  { ref: 'EVT-002', name: 'Conception & fabrication de stand', kind: 'service', category: 'Événementiel', unit: 'm²', price: 2800 },
  { ref: 'EVT-003', name: "Couverture photo & vidéo d'événement", kind: 'service', category: 'Événementiel', unit: 'jour', price: 7000 },
  // Digital marketing
  { ref: 'DM-001', name: 'Gestion des réseaux sociaux', kind: 'service', category: 'Marketing digital', unit: 'mois', price: 6000 },
  { ref: 'DM-002', name: 'Gestion de campagnes Meta / Google Ads', kind: 'service', category: 'Marketing digital', unit: 'mois', price: 4000 },
  { ref: 'DM-003', name: 'Création de contenu — pack 10 publications', kind: 'service', category: 'Marketing digital', unit: 'pack', price: 3500 },
  // Physical items (stock tracked)
  { ref: 'PRD-001', name: 'Roll-up 85 × 200 cm imprimé', kind: 'product', category: 'Supports imprimés', unit: 'unité', price: 650, track_stock: true, stock_initial: 20, stock_min: 5 },
  { ref: 'PRD-002', name: 'X-banner / kakémono 80 × 180 cm', kind: 'product', category: 'Supports imprimés', unit: 'unité', price: 450, track_stock: true, stock_initial: 15, stock_min: 5 },
  { ref: 'PRD-003', name: 'Flyers A5 — lot de 1 000', kind: 'product', category: 'Supports imprimés', unit: 'lot', price: 900, track_stock: true, stock_initial: 10, stock_min: 3 },
  { ref: 'PRD-004', name: 'T-shirt personnalisé', kind: 'product', category: 'Merchandising', unit: 'unité', price: 90, track_stock: true, stock_initial: 100, stock_min: 25 },
  { ref: 'PRD-005', name: 'Disque SSD 1 To — livraison des rushes', kind: 'product', category: 'Matériel', unit: 'unité', price: 1100, track_stock: true, stock_initial: 6, stock_min: 2 },
  { ref: 'PRD-006', name: 'Clé USB personnalisée 32 Go', kind: 'product', category: 'Merchandising', unit: 'unité', price: 75, track_stock: true, stock_initial: 50, stock_min: 10 },
];
