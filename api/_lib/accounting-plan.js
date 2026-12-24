// @ts-check
/**
 * Accounting: chart of accounts (Plan comptable marocain, CGNC, normal model) and default rules.
 * Account names are the official French ones, as they must appear in the books; they are not translated.
 */

/** @type {[string, string][]} */
export const CHART = [
  ['1111', 'Capital social'],
  ['1140', 'Réserve légale'],
  ['1152', 'Réserves facultatives'],
  ['1161', 'Report à nouveau (solde créditeur)'],
  ['1169', 'Report à nouveau (solde débiteur)'],
  ['1481', 'Emprunts auprès des établissements de crédit'],
  ['2110', 'Frais préliminaires'],
  ['2220', 'Brevets, marques, droits et valeurs similaires'],
  ['2321', 'Bâtiments'],
  ['2327', 'Agencements et aménagements des constructions'],
  ['2332', 'Matériel et outillage'],
  ['2340', 'Matériel de transport'],
  ['2351', 'Mobilier de bureau'],
  ['2352', 'Matériel de bureau'],
  ['2355', 'Matériel informatique'],
  ['2486', 'Dépôts et cautionnements versés'],
  ['2811', 'Amortissements des frais préliminaires'],
  ['2822', 'Amortissements des brevets, marques, droits et valeurs similaires'],
  ['28321', 'Amortissements des bâtiments'],
  ['28327', 'Amortissements des agencements et aménagements des constructions'],
  ['28332', 'Amortissements du matériel et outillage'],
  ['2834', 'Amortissements du matériel de transport'],
  ['28351', 'Amortissements du mobilier de bureau'],
  ['28352', 'Amortissements du matériel de bureau'],
  ['28355', 'Amortissements du matériel informatique'],
  ['3111', 'Marchandises'],
  ['3411', 'Fournisseurs - avances et acomptes versés'],
  ['3421', 'Clients'],
  ['3424', 'Clients douteux ou litigieux'],
  ['3431', 'Avances et acomptes au personnel'],
  ['3453', 'Acomptes sur impôts sur les résultats'],
  ['34551', 'Etat - TVA récupérable sur immobilisations'],
  ['34552', 'Etat - TVA récupérable sur les charges'],
  ['3456', 'Etat - crédit de TVA'],
  ['3458', 'Etat - autres comptes débiteurs'],
  ['3461', 'Associés - comptes d’apport en société'],
  ['3491', 'Charges constatées d’avance'],
  ['3497', 'Comptes transitoires ou d’attente débiteurs'],
  ['4411', 'Fournisseurs'],
  ['4421', 'Clients - avances et acomptes reçus'],
  ['4432', 'Rémunérations dues au personnel'],
  ['4441', 'Caisse nationale de sécurité sociale'],
  ['4443', 'Caisses de retraite'],
  ['4445', 'Mutuelles'],
  ['4452', 'Etat, impôts, taxes et assimilés'],
  ['44525', 'Etat, impôt sur les salaires (IR)'],
  ['4453', 'Etat, impôts sur les résultats'],
  ['4455', 'Etat, TVA facturée'],
  ['4456', 'Etat, TVA due'],
  ['4457', 'Etat, impôts et taxes à payer'],
  ['4463', 'Comptes courants des associés créditeurs'],
  ['4465', 'Associés, dividendes à payer'],
  ['4491', 'Produits constatés d’avance'],
  ['4497', 'Comptes transitoires ou d’attente créditeurs'],
  ['5141', 'Banques'],
  ['5161', 'Caisses'],
  ['5520', 'Crédits d’escompte'],
  ['6111', 'Achats de marchandises'],
  ['6121', 'Achats de matières premières'],
  ['6122', 'Achats de matières et fournitures consommables'],
  ['6125', 'Achats non stockés de matières et de fournitures'],
  ['6126', 'Achats de travaux, études et prestations de service'],
  ['6131', 'Locations et charges locatives'],
  ['6132', 'Redevances de crédit-bail'],
  ['6133', 'Entretien et réparations'],
  ['6134', 'Primes d’assurances'],
  ['6135', 'Rémunérations du personnel extérieur à l’entreprise'],
  ['6136', 'Rémunérations d’intermédiaires et honoraires'],
  ['6137', 'Redevances pour brevets, marques, droits et valeurs similaires'],
  ['6141', 'Etudes, recherches et documentation'],
  ['6142', 'Transports'],
  ['6143', 'Déplacements, missions et réceptions'],
  ['6144', 'Publicité, publications et relations publiques'],
  ['6145', 'Frais postaux et frais de télécommunications'],
  ['6146', 'Cotisations et dons'],
  ['6147', 'Services bancaires'],
  ['6161', 'Impôts et taxes directs'],
  ['6165', 'Impôts et taxes indirects'],
  ['6167', 'Impôts, taxes et droits assimilés'],
  ['6171', 'Rémunérations du personnel'],
  ['6174', 'Charges sociales'],
  ['6176', 'Charges sociales diverses'],
  ['6191', 'Dotations aux amortissements des immobilisations en non-valeurs'],
  ['6192', 'Dotations aux amortissements des immobilisations incorporelles'],
  ['6193', 'Dotations aux amortissements des immobilisations corporelles'],
  ['6311', 'Intérêts des emprunts et dettes'],
  ['6331', 'Pertes de change propres à l’exercice'],
  ['6583', 'Pénalités et amendes fiscales ou pénales'],
  ['6585', 'Créances devenues irrécouvrables'],
  ['6701', 'Impôts sur les bénéfices'],
  ['6705', 'Imposition minimale annuelle des sociétés'],
  ['7111', 'Ventes de marchandises au Maroc'],
  ['7113', 'Ventes de marchandises à l’étranger'],
  ['7124', 'Ventes de services produits au Maroc'],
  ['7125', 'Ventes de services produits à l’étranger'],
  ['7127', 'Ventes et produits accessoires'],
  ['7331', 'Gains de change propres à l’exercice'],
  ['7381', 'Intérêts et produits assimilés'],
  ['7513', 'Produits des cessions des immobilisations corporelles'],
];

export const JOURNALS = /** @type {const} */ (['VTE', 'ACH', 'BQ', 'CS', 'OD', 'AN']);

/** Where an expense without a usable category waits until the accountant sorts it. */
export const PENDING_ACCOUNT = '3497';

/** Cash invoices from this amount (TTC, MAD) give no right to deduct VAT (CGI, article 106). */
export const CASH_VAT_LIMIT = 5000;

/** Defaults of the accounting settings (table acc_state). Stored values are merged over these. */
export const ACC_DEFAULTS = {
  /** First day kept in these books; earlier balances come from an opening entry (journal AN). */
  start: '2026-01-01',
  /** Last day of the closed months ('' = nothing closed yet). Only changed by closing or reopening. */
  closed_until: '',
  vat_regime: 'encaissement',
  vat_period: 'month',
  /** First day of the first VAT return prepared here: the ones before this module existed were filed elsewhere. */
  vat_start: '2026-12-01',
  vat_opening_credit: 0,
  /** Post payslips (HR documents). Off: salaries are booked from the expenses. */
  payroll: false,
  bank_account: '5141',
  cash_account: '5161',
  sales: { service: '7124', product: '7111', service_export: '7125', product_export: '7113' },
  purchases: { service: '6126', product: '6111' },
  /** @type {Record<string, string>} expense category => account */
  categories: {
    'Loyer & charges': '6131',
    'Salaires & honoraires': '6171',
    'Sous-traitance': '6126',
    'Matériel & équipement': '2332',
    'Location matériel (tournage)': '6131',
    'Logiciels & abonnements': '6137',
    'Transport & déplacements': '6143',
    'Marketing & publicité': '6144',
    'Télécom & internet': '6145',
    'Fournitures': '6125',
    'Frais bancaires': '6147',
    'Impôts & taxes': '6161',
  },
  /** @type {Record<string, number>} yearly straight-line depreciation rate (%) per fixed-asset account */
  depreciation: { 2110: 20, 2220: 20, 2321: 5, 2327: 10, 2332: 10, 2340: 20, 2351: 10, 2352: 10, 2355: 20 },
  /** @type {{ code: string, name: string }[]} accounts added by the accountant */
  accounts: [],
};
/** @typedef {typeof ACC_DEFAULTS} AccSettings */

/** Expense category booked against 4432 (salaries due) when payslips are posted. */
export const SALARY_CATEGORY = 'Salaires & honoraires';
