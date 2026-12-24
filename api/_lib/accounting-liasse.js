// @ts-check
/**
 * Tax package (liasse fiscale, CGNC "modèle normal"): the tables of the DGI's form, filled from the trial balance.
 * Pure functions. Labels stay in French, as printed on the official form.
 */
import { balance, depreciated, r2, taxEstimate } from './accounting-engine.js';

/** @typedef {import('./accounting-engine.js').Entry} Entry */
/** @typedef {{ account: string, opening: number, debit: number, credit: number, closing: number }} Bal */
/** @typedef {{ label: string, v: (number | string | null)[], k?: 'head' | 'sub' | 'total' }} Row */
/** @typedef {{ id: string, no: string, title: string, cols: string[], rows: Row[], note?: string }} Table */
/**
 * What the books cannot know, typed by the accountant.
 * @typedef {{ label: string, amount: number, side: 'add' | 'less', current: boolean }} Adjustment
 * @typedef {{ name: string, id_number: string, shares: number, nominal: number }} Partner
 * @typedef {{ adjustments: Adjustment[], deficits: number, no_minimum: boolean, dividends: number, partners: Partner[] }} YearData
 */

const has = (/** @type {string} */ account, /** @type {string[]} */ prefixes) => prefixes.some((p) => account.startsWith(p));

/**
 * Balance sheet groups that switch sides with their balance: a supplier we overpaid is a claim, a client who
 * paid too much is a debt.
 */
const SWITCH = /** @type {Record<string, string>} */ ({ 341: '441', 342: '442', 343: '443', 345: '445', 346: '446', 348: '448', 349: '449', 514: '554', 516: '554' });
const BACK = /** @type {Record<string, string>} */ ({ 441: '341', 442: '342', 443: '343', 444: '348', 445: '345', 446: '346', 448: '348', 449: '349', 552: '514', 553: '514', 554: '514' });

/** Balance at the end of the year, each account in the group where it must be shown. Debit is positive. @param {Bal[]} rows */
function placed(rows) {
  /** @type {Map<string, number>} */
  const map = new Map();
  for (const r of rows) {
    if (!r.closing) continue;
    const g = r.account.slice(0, 3);
    const to = r.closing < 0 ? SWITCH[g] : BACK[g];
    const key = to || r.account;
    map.set(key, r2((map.get(key) || 0) + r.closing));
  }
  return map;
}
/** @param {Map<string, number>} m @param {string[]} prefixes */
const pick = (m, prefixes) => {
  let s = 0;
  for (const [a, v] of m) if (has(a, prefixes)) s += v;
  return r2(s);
};

const HEAD = (/** @type {string} */ label, n = 0) => /** @type {Row} */ ({ label, v: Array(n).fill(null), k: 'head' });
const add = (/** @type {number[][]} */ list, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => r2(list.reduce((a, r) => a + r[i], 0)));

/** [label, accounts, accounts of depreciation and provisions] @type {[string, [string, string[], string[]][]][]} */
const ASSETS_FIXED = [
  ['Immobilisations en non-valeurs (A)', [['Frais préliminaires', ['211'], ['2811']], ['Charges à répartir sur plusieurs exercices', ['212'], ['2812']], ['Primes de remboursement des obligations', ['213'], ['2813']]]],
  ['Immobilisations incorporelles (B)', [['Immobilisations en recherche et développement', ['221'], ['2821']], ['Brevets, marques, droits et valeurs similaires', ['222'], ['2822', '2922']], ['Fonds commercial', ['223'], ['2823', '2923']], ['Autres immobilisations incorporelles', ['228'], ['2828', '2928', '2920']]]],
  ['Immobilisations corporelles (C)', [['Terrains', ['231'], ['2831', '2931']], ['Constructions', ['232'], ['2832', '2932']], ['Installations techniques, matériel et outillage', ['233'], ['2833', '2933']], ['Matériel de transport', ['234'], ['2834', '2934']], ['Mobilier, matériel de bureau et aménagements divers', ['235'], ['2835', '2935']], ['Autres immobilisations corporelles', ['238'], ['2838', '2938', '2930']], ['Immobilisations corporelles en cours', ['239'], ['2939']]]],
  ['Immobilisations financières (D)', [['Prêts immobilisés', ['241'], ['2941']], ['Autres créances financières', ['248'], ['2948']], ['Titres de participation', ['251'], ['2951']], ['Autres titres immobilisés', ['258'], ['2958']]]],
  ['Écarts de conversion actif (E)', [['Diminution des créances immobilisées', ['271'], []], ['Augmentation des dettes de financement', ['272'], []]]],
];
/** @type {typeof ASSETS_FIXED} */
const ASSETS_CURRENT = [
  ['Stocks (F)', [['Marchandises', ['311'], ['3911']], ['Matières et fournitures consommables', ['312'], ['3912']], ['Produits en cours', ['313'], ['3913']], ['Produits intermédiaires et produits résiduels', ['314'], ['3914']], ['Produits finis', ['315'], ['3915']]]],
  ['Créances de l’actif circulant (G)', [['Fournisseurs débiteurs, avances et acomptes', ['341'], ['3941']], ['Clients et comptes rattachés', ['342'], ['3942']], ['Personnel', ['343'], ['3943']], ['État', ['345'], ['3945']], ['Comptes d’associés', ['346'], ['3946']], ['Autres débiteurs', ['348'], ['3948']], ['Comptes de régularisation actif', ['349'], ['3949']]]],
  ['Titres et valeurs de placement (H)', [['Titres et valeurs de placement', ['35'], ['395']]]],
  ['Écarts de conversion actif, éléments circulants (I)', [['Écarts de conversion actif, éléments circulants', ['37'], []]]],
];
/** @type {[string, string[], string[]][]} */
const ASSETS_CASH = [['Chèques et valeurs à encaisser', ['511'], ['5911']], ['Banques, T.G. et C.C.P. débiteurs', ['512', '513', '514', '515'], ['5914', '5900']], ['Caisse, régies d’avances et accréditifs', ['516'], ['5916']]];
/** @type {[string, [string, string[]][]][]} */
const LIABILITIES_PERMANENT = [
  ['Capitaux propres (A)', [['Capital social ou personnel', ['1111', '1112', '1113', '1117']], ['Moins : actionnaires, capital souscrit non appelé', ['1119']], ['Prime d’émission, de fusion, d’apport', ['112']], ['Écarts de réévaluation', ['113']], ['Réserve légale', ['114']], ['Autres réserves', ['115']], ['Report à nouveau', ['116']], ['Résultats nets en instance d’affectation', ['118']], ['Résultat net de l’exercice', ['*']]]],
  ['Capitaux propres assimilés (B)', [['Subventions d’investissement', ['131']], ['Provisions réglementées', ['135']]]],
  ['Dettes de financement (C)', [['Emprunts obligataires', ['141']], ['Autres dettes de financement', ['148']]]],
  ['Provisions durables pour risques et charges (D)', [['Provisions pour risques', ['151']], ['Provisions pour charges', ['155']]]],
  ['Écarts de conversion passif (E)', [['Augmentation des créances immobilisées', ['171']], ['Diminution des dettes de financement', ['172']]]],
];
/** @type {typeof LIABILITIES_PERMANENT} */
const LIABILITIES_CURRENT = [
  ['Dettes du passif circulant (F)', [['Fournisseurs et comptes rattachés', ['441']], ['Clients créditeurs, avances et acomptes', ['442']], ['Personnel', ['443']], ['Organismes sociaux', ['444']], ['État', ['445']], ['Comptes d’associés', ['446']], ['Autres créanciers', ['448']], ['Comptes de régularisation passif', ['449']]]],
  ['Autres provisions pour risques et charges (G)', [['Autres provisions pour risques et charges', ['45']]]],
  ['Écarts de conversion passif, éléments circulants (H)', [['Écarts de conversion passif, éléments circulants', ['47']]]],
];
/** @type {[string, string[]][]} */
const LIABILITIES_CASH = [['Crédits d’escompte', ['552']], ['Crédits de trésorerie', ['553']], ['Banques (soldes créditeurs)', ['554']]];

/** @param {Map<string, number>} now @param {Map<string, number> | null} before @returns {{ table: Table, total: number }} */
function assets(now, before) {
  /** @type {Row[]} */
  const rows = [];
  const line = (/** @type {[string, string[], string[]]} */ [label, gross, less]) => {
    const g = pick(now, gross);
    const d = r2(-pick(now, less));
    const p = before ? r2(pick(before, gross) + pick(before, less)) : 0;
    const v = [g, d, r2(g - d), p];
    rows.push({ label, v });
    return v;
  };
  const block = (/** @type {typeof ASSETS_FIXED} */ groups, /** @type {string} */ total) => {
    const sums = [];
    for (const [title, items] of groups) {
      const at = rows.push(HEAD(title)) - 1;
      const s = add(items.map(line), 4);
      rows[at] = { label: title, v: s, k: 'sub' };
      sums.push(s);
    }
    const t = add(sums, 4);
    rows.push({ label: total, v: t, k: 'total' });
    return t;
  };
  const one = block(ASSETS_FIXED, 'TOTAL I (A+B+C+D+E)');
  const two = block(ASSETS_CURRENT, 'TOTAL II (F+G+H+I)');
  rows.push(HEAD('Trésorerie actif', 4));
  const three = add(ASSETS_CASH.map(line), 4);
  rows.push({ label: 'TOTAL III', v: three, k: 'total' });
  const all = add([one, two, three], 4);
  rows.push({ label: 'TOTAL GÉNÉRAL (I+II+III)', v: all, k: 'total' });
  return { table: { id: 'actif', no: '1', title: 'Bilan (actif)', cols: ['Brut', 'Amortissements et provisions', 'Net', 'Net exercice précédent'], rows }, total: all[2] };
}

/** @param {Map<string, number>} now @param {Map<string, number> | null} before @param {number} result @param {number} resultBefore @returns {{ table: Table, total: number }} */
function liabilities(now, before, result, resultBefore) {
  /** @type {Row[]} */
  const rows = [];
  const line = (/** @type {[string, string[]]} */ [label, accounts]) => {
    const v = accounts[0] === '*' ? [result, resultBefore] : [r2(-pick(now, accounts)), before ? r2(-pick(before, accounts)) : 0];
    rows.push({ label, v });
    return v;
  };
  const block = (/** @type {typeof LIABILITIES_PERMANENT} */ groups, /** @type {string} */ total) => {
    const sums = [];
    for (const [title, items] of groups) {
      const at = rows.push(HEAD(title)) - 1;
      const s = add(items.map(line), 2);
      rows[at] = { label: title, v: s, k: 'sub' };
      sums.push(s);
    }
    const t = add(sums, 2);
    rows.push({ label: total, v: t, k: 'total' });
    return t;
  };
  const one = block(LIABILITIES_PERMANENT, 'TOTAL I (A+B+C+D+E)');
  const two = block(LIABILITIES_CURRENT, 'TOTAL II (F+G+H)');
  rows.push(HEAD('Trésorerie passif', 2));
  const three = add(LIABILITIES_CASH.map(line), 2);
  rows.push({ label: 'TOTAL III', v: three, k: 'total' });
  const all = add([one, two, three], 2);
  rows.push({ label: 'TOTAL GÉNÉRAL (I+II+III)', v: all, k: 'total' });
  return { table: { id: 'passif', no: '1', title: 'Bilan (passif)', cols: ['Exercice', 'Exercice précédent'], rows }, total: all[0] };
}

/** Amounts of a CPC row: the year, earlier years (accounts whose 4th digit is 8), total, last year. @param {Bal[]} now @param {Bal[] | null} before @param {string[]} prefixes @param {number} sign */
function cpcValues(now, before, prefixes, sign) {
  const sum = (/** @type {Bal[]} */ list, /** @type {(a: string) => boolean} */ f) => r2(sign * list.filter((r) => has(r.account, prefixes) && f(r.account)).reduce((a, r) => a + r.closing, 0));
  const old = (/** @type {string} */ a) => a[3] === '8';
  const own = sum(now, (a) => !old(a));
  const past = sum(now, old);
  return [own, past, r2(own + past), before ? sum(before, () => true) : 0];
}

/** @param {Bal[]} now @param {Bal[] | null} before */
function incomeStatement(now, before) {
  /** @type {Row[]} */
  const rows = [];
  const line = (/** @type {string} */ label, /** @type {string[]} */ accounts, /** @type {number} */ sign) => {
    const v = cpcValues(now, before, accounts, sign);
    rows.push({ label, v });
    return v;
  };
  const total = (/** @type {string} */ label, /** @type {number[]} */ v, /** @type {'sub' | 'total'} */ k = 'total') => {
    rows.push({ label, v, k });
    return v;
  };
  const minus = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.map((x, i) => r2(x - b[i]));
  const plus = (/** @type {number[][]} */ ...l) => add(l, 4);

  rows.push(HEAD('I. Produits d’exploitation', 4));
  const goods = line('Ventes de marchandises (en l’état)', ['711'], -1);
  const services = line('Ventes de biens et services produits', ['712'], -1);
  const turnover = total('Chiffre d’affaires', plus(goods, services), 'sub');
  const one = total('TOTAL I', plus(turnover, line('Variation de stocks de produits', ['713'], -1), line('Immobilisations produites par l’entreprise pour elle-même', ['714'], -1), line('Subventions d’exploitation', ['716'], -1), line('Autres produits d’exploitation', ['718'], -1), line('Reprises d’exploitation, transferts de charges', ['719'], -1)));
  rows.push(HEAD('II. Charges d’exploitation', 4));
  const two = total('TOTAL II', plus(line('Achats revendus de marchandises', ['611'], 1), line('Achats consommés de matières et fournitures', ['612'], 1), line('Autres charges externes', ['613', '614'], 1), line('Impôts et taxes', ['616'], 1), line('Charges de personnel', ['617'], 1), line('Autres charges d’exploitation', ['618'], 1), line('Dotations d’exploitation', ['619'], 1)));
  const three = total('III. RÉSULTAT D’EXPLOITATION (I-II)', minus(one, two));
  rows.push(HEAD('IV. Produits financiers', 4));
  const four = total('TOTAL IV', plus(line('Produits des titres de participation et autres titres immobilisés', ['732'], -1), line('Gains de change', ['733'], -1), line('Intérêts et autres produits financiers', ['738'], -1), line('Reprises financières, transferts de charges', ['739'], -1)));
  rows.push(HEAD('V. Charges financières', 4));
  const five = total('TOTAL V', plus(line('Charges d’intérêts', ['631'], 1), line('Pertes de change', ['633'], 1), line('Autres charges financières', ['638'], 1), line('Dotations financières', ['639'], 1)));
  const six = total('VI. RÉSULTAT FINANCIER (IV-V)', minus(four, five));
  const seven = total('VII. RÉSULTAT COURANT (III+VI)', plus(three, six));
  rows.push(HEAD('VIII. Produits non courants', 4));
  const eight = total('TOTAL VIII', plus(line('Produits des cessions d’immobilisations', ['751'], -1), line('Subventions d’équilibre', ['756'], -1), line('Reprises sur subventions d’investissement', ['757'], -1), line('Autres produits non courants', ['758'], -1), line('Reprises non courantes, transferts de charges', ['759'], -1)));
  rows.push(HEAD('IX. Charges non courantes', 4));
  const nine = total('TOTAL IX', plus(line('Valeurs nettes d’amortissements des immobilisations cédées', ['651'], 1), line('Subventions accordées', ['656'], 1), line('Autres charges non courantes', ['658'], 1), line('Dotations non courantes aux amortissements et aux provisions', ['659'], 1)));
  const ten = total('X. RÉSULTAT NON COURANT (VIII-IX)', minus(eight, nine));
  const eleven = total('XI. RÉSULTAT AVANT IMPÔTS (VII+X)', plus(seven, ten));
  const twelve = line('XII. Impôts sur les résultats', ['670'], 1);
  const result = total('XIII. RÉSULTAT NET (XI-XII)', minus(eleven, twelve));
  total('XIV. TOTAL DES PRODUITS (I+IV+VIII)', plus(one, four, eight));
  total('XV. TOTAL DES CHARGES (II+V+IX+XII)', plus(two, five, nine, twelve));
  return { rows, turnover: turnover[2], result: result[2], before: result[3], base: r2(one[2] + four[2] - pickBal(now, ['719', '739', '713', '714'], -1)) };
}
/** @param {Bal[]} rows @param {string[]} prefixes @param {number} sign */
const pickBal = (rows, prefixes, sign) => r2(sign * rows.filter((r) => has(r.account, prefixes)).reduce((a, r) => a + r.closing, 0));

/** Management balances and cash flow (ESG). @param {Bal[]} now @param {Bal[] | null} before @param {number} dividends */
function esg(now, before, dividends) {
  /** @type {Row[]} */
  const rows = [];
  const lists = [now, before || []];
  const v = (/** @type {string[]} */ p, /** @type {number} */ sign) => lists.map((l) => pickBal(l, p, sign));
  const push = (/** @type {string} */ label, /** @type {number[]} */ x, /** @type {Row['k']} */ k = undefined) => {
    rows.push({ label, v: x, ...(k ? { k } : {}) });
    return x;
  };
  const calc = (/** @type {number[][]} */ plus, /** @type {number[][]} */ less = []) => [0, 1].map((i) => r2(plus.reduce((a, x) => a + x[i], 0) - less.reduce((a, x) => a + x[i], 0)));
  rows.push(HEAD('Tableau de formation des résultats (T.F.R.)', 2));
  const m = push('I. MARGE BRUTE SUR VENTES EN L’ÉTAT', calc([push('Ventes de marchandises (en l’état)', v(['711'], -1))], [push('- Achats revendus de marchandises', v(['611'], 1))]), 'sub');
  const p = push('II. PRODUCTION DE L’EXERCICE', calc([push('Ventes de biens et services produits', v(['712'], -1)), push('Variation de stocks de produits', v(['713'], -1)), push('Immobilisations produites par l’entreprise pour elle-même', v(['714'], -1))]), 'sub');
  const c = push('III. CONSOMMATION DE L’EXERCICE', calc([push('Achats consommés de matières et fournitures', v(['612'], 1)), push('Autres charges externes', v(['613', '614'], 1))]), 'sub');
  const va = push('IV. VALEUR AJOUTÉE (I+II-III)', calc([m, p], [c]), 'total');
  const ebe = push('V. EXCÉDENT BRUT D’EXPLOITATION (E.B.E.) OU INSUFFISANCE BRUTE', calc([va, push('+ Subventions d’exploitation', v(['716'], -1))], [push('- Impôts et taxes', v(['616'], 1)), push('- Charges de personnel', v(['617'], 1))]), 'total');
  const rex = push('VI. RÉSULTAT D’EXPLOITATION', calc([ebe, push('+ Autres produits d’exploitation', v(['718'], -1)), push('+ Reprises d’exploitation, transferts de charges', v(['719'], -1))], [push('- Autres charges d’exploitation', v(['618'], 1)), push('- Dotations d’exploitation', v(['619'], 1))]), 'total');
  const fin = push('VII. RÉSULTAT FINANCIER', v(['73', '63'], -1));
  const cur = push('VIII. RÉSULTAT COURANT', calc([rex, fin]), 'total');
  const non = push('IX. RÉSULTAT NON COURANT', v(['75', '65'], -1));
  const net = push('X. RÉSULTAT NET DE L’EXERCICE', calc([cur, non], [push('- Impôts sur les résultats', v(['670'], 1))]), 'total');
  rows.push(HEAD('Capacité d’autofinancement (C.A.F.) et autofinancement', 2));
  push('Résultat net de l’exercice', net);
  const caf = push('CAPACITÉ D’AUTOFINANCEMENT (C.A.F.)', calc(
    [net, push('+ Dotations d’exploitation', v(['6191', '6192', '6193', '6194', '6195'], 1)), push('+ Dotations financières', v(['6391', '6392', '6393'], 1)), push('+ Dotations non courantes', v(['6591', '6594', '6595'], 1)), push('+ Valeurs nettes d’amortissements des immobilisations cédées', v(['651'], 1))],
    [push('- Reprises d’exploitation', v(['7191', '7192', '7193', '7194', '7195'], -1)), push('- Reprises financières', v(['7391', '7392', '7393'], -1)), push('- Reprises non courantes', v(['757', '7591', '7594', '7595'], -1)), push('- Produits des cessions d’immobilisations', v(['751'], -1))],
  ), 'total');
  push('AUTOFINANCEMENT', calc([caf], [push('- Distributions de bénéfices', [dividends, 0])]), 'total');
  return rows;
}

/** [post, detail lines] @type {[string, number, [string, string[]][]][]} */
const DETAIL = [
  ['611 Achats revendus de marchandises', 1, [['Achats de marchandises', ['6111', '6112', '6118', '6119']], ['Variation des stocks de marchandises', ['6114']]]],
  ['612 Achats consommés de matières et fournitures', 1, [['Achats de matières premières', ['6121']], ['Achats de matières et fournitures consommables et d’emballages', ['6122', '6123']], ['Variation des stocks de matières et fournitures', ['6124']], ['Achats non stockés de matières et de fournitures', ['6125']], ['Achats de travaux, études et prestations de services', ['6126']]]],
  ['613/614 Autres charges externes', 1, [['Locations et charges locatives', ['6131']], ['Redevances de crédit-bail', ['6132']], ['Entretien et réparations', ['6133']], ['Primes d’assurances', ['6134']], ['Rémunérations du personnel extérieur à l’entreprise', ['6135']], ['Rémunérations d’intermédiaires et honoraires', ['6136']], ['Redevances pour brevets, marques, droits', ['6137']], ['Transports', ['6142']], ['Déplacements, missions et réceptions', ['6143']]]],
  ['617 Charges de personnel', 1, [['Rémunération du personnel', ['6171']], ['Charges sociales', ['6174']]]],
  ['618 Autres charges d’exploitation', 1, [['Jetons de présence', ['6181']], ['Pertes sur créances irrécouvrables', ['6182']]]],
  ['638 Autres charges financières', 1, [['Charges nettes sur cessions de titres et valeurs de placement', ['6385']]]],
  ['658 Autres charges non courantes', 1, [['Pénalités sur marchés et débits', ['6581']], ['Rappels d’impôts (autres qu’impôts sur les résultats)', ['6582']], ['Pénalités et amendes fiscales', ['6583']], ['Créances devenues irrécouvrables', ['6585']]]],
  ['711 Ventes de marchandises', -1, [['Ventes de marchandises au Maroc', ['7111']], ['Ventes de marchandises à l’étranger', ['7113']]]],
  ['712 Ventes de biens et services produits', -1, [['Ventes de biens au Maroc', ['7121']], ['Ventes de biens à l’étranger', ['7122', '7123']], ['Ventes de services au Maroc', ['7124']], ['Ventes de services à l’étranger', ['7125']], ['Redevances pour brevets, marques, droits', ['7126']]]],
  ['713 Variation des stocks de produits', -1, []],
  ['718 Autres produits d’exploitation', -1, [['Jetons de présence reçus', ['7181']]]],
  ['719 Reprises d’exploitation, transferts de charges', -1, [['Reprises', ['7191', '7192', '7193', '7194', '7195', '7196']], ['Transferts de charges', ['7197']]]],
  ['738 Intérêts et autres produits financiers', -1, [['Intérêts et produits assimilés', ['7381']], ['Revenus des créances rattachées à des participations', ['7383']], ['Produits nets sur cessions de titres et valeurs de placement', ['7385']]]],
];
/** @param {Bal[]} now @param {Bal[] | null} before */
function detail(now, before) {
  /** @type {Row[]} */
  const rows = [];
  for (const [title, sign, items] of DETAIL) {
    const groups = title.split(' ')[0].split('/');
    const v = (/** @type {string[]} */ p) => [pickBal(now, p, sign), pickBal(before || [], p, sign)];
    rows.push(HEAD(title, 2));
    const all = v(groups);
    const parts = items.map(([label, p]) => {
      const x = v(p);
      rows.push({ label, v: x });
      return x;
    });
    const known = add(parts, 2);
    rows.push({ label: 'Reste du poste', v: [r2(all[0] - known[0]), r2(all[1] - known[1])] }, { label: 'Total', v: all, k: 'sub' });
  }
  return rows;
}

/** Trial balance where the opening entry (journal AN) counts as the opening, not as a purchase of the year. @param {Entry[]} entries @param {string} from @param {string} to */
function movements(entries, from, to) {
  const rows = new Map(balance(entries, from, to).map((r) => [r.account, { ...r }]));
  for (const e of entries) {
    if (e.journal !== 'AN' || e.date < from || e.date > to) continue;
    for (const l of e.lines) {
      const r = rows.get(l.account);
      if (!r) continue;
      r.opening = r2(r.opening + l.debit - l.credit);
      r.debit = r2(r.debit - l.debit);
      r.credit = r2(r.credit - l.credit);
    }
  }
  return [...rows.values()];
}

/** @type {[string, [string, string[]][]][]} */
const FIXED = [
  ['Immobilisations en non-valeurs', [['Frais préliminaires', ['211']], ['Charges à répartir sur plusieurs exercices', ['212']], ['Primes de remboursement des obligations', ['213']]]],
  ['Immobilisations incorporelles', [['Recherche et développement', ['221']], ['Brevets, marques, droits et valeurs similaires', ['222']], ['Fonds commercial', ['223']], ['Autres immobilisations incorporelles', ['228']]]],
  ['Immobilisations corporelles', [['Terrains', ['231']], ['Constructions', ['232']], ['Installations techniques, matériel et outillage', ['233']], ['Matériel de transport', ['234']], ['Mobilier, matériel de bureau et aménagements', ['235']], ['Autres immobilisations corporelles', ['238']], ['Immobilisations corporelles en cours', ['239']]]],
];
/** @param {number} n @param {(prefixes: string[]) => number[]} values */
function fixedRows(n, values) {
  /** @type {Row[]} */
  const rows = [];
  const sums = [];
  for (const [title, items] of FIXED) {
    const list = items.map(([label, p]) => ({ label, v: values(p) }));
    const s = add(list.map((x) => x.v), n);
    rows.push({ label: title, v: s, k: 'sub' }, ...list);
    sums.push(s);
  }
  rows.push({ label: 'TOTAL', v: add(sums, n), k: 'total' });
  return rows;
}

/** @param {any} input @returns {YearData} */
export function yearData(input) {
  const i = input && typeof input === 'object' ? input : {};
  const n = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Math.max(0, r2(Number(v))) : 0);
  const s = (/** @type {any} */ v, /** @type {number} */ max) => String(v ?? '').trim().slice(0, max);
  return {
    adjustments: (Array.isArray(i.adjustments) ? i.adjustments : []).slice(0, 60).map((/** @type {any} */ a) => ({ label: s(a?.label, 160), amount: n(a?.amount), side: /** @type {'add' | 'less'} */ (a?.side === 'less' ? 'less' : 'add'), current: a?.current !== false })).filter((/** @type {Adjustment} */ a) => a.label && a.amount),
    deficits: n(i.deficits),
    no_minimum: i.no_minimum === true,
    dividends: n(i.dividends),
    meeting: { date: /^20\d{2}-\d{2}-\d{2}$/.test(i.meeting?.date || '') ? String(i.meeting.date) : '', time: s(i.meeting?.time, 5), chair: s(i.meeting?.chair, 160), reserve: i.meeting?.reserve === null || i.meeting?.reserve === undefined || i.meeting?.reserve === '' ? null : n(i.meeting.reserve), dividends: n(i.meeting?.dividends) },
    partners: (Array.isArray(i.partners) ? i.partners : []).slice(0, 50).map((/** @type {any} */ p) => ({ name: s(p?.name, 160), id_number: s(p?.id_number, 40), shares: n(p?.shares), nominal: n(p?.nominal) })).filter((/** @type {Partner} */ p) => p.name),
  };
}

/**
 * @param {Entry[]} entries @param {{ from: string, to: string }} range @param {string} start first day of the books @param {YearData} data
 * @param {{ key: string, account: string, date: string, label: string, ref: string, value: number, rate: number }[]} assetList
 */
export function liasse(entries, { from, to }, start, data, assetList) {
  const year = Number(to.slice(0, 4));
  const now = balance(entries, from, to);
  const hasBefore = `${year - 1}-12-31` >= start;
  const before = hasBefore ? balance(entries, `${year - 1}-01-01`, `${year - 1}-12-31`) : null;
  const cpc = incomeStatement(now, before);
  const a = assets(placed(now), before && placed(before));
  const l = liabilities(placed(now), before && placed(before), cpc.result, cpc.before);

  // ---- from the accounting result to the tax result
  const taxBooked = pickBal(now, ['670'], 1);
  const penalties = pickBal(now, ['6583'], 1);
  /** @type {Adjustment[]} */
  const auto = [];
  if (taxBooked > 0) auto.push({ label: 'Impôt sur les résultats comptabilisé (670)', amount: taxBooked, side: 'add', current: false });
  if (penalties > 0) auto.push({ label: 'Pénalités et amendes (6583)', amount: penalties, side: 'add', current: false });
  const adj = [...auto, ...data.adjustments];
  const sumOf = (/** @type {'add' | 'less'} */ side) => r2(adj.filter((x) => x.side === side).reduce((s, x) => s + x.amount, 0));
  const gross = r2(cpc.result + sumOf('add') - sumOf('less'));
  const used = gross > 0 ? Math.min(gross, data.deficits) : 0;
  const fiscal = r2(gross - used);
  const est = taxEstimate(fiscal, cpc.base);
  const minimum = data.no_minimum ? 0 : est.minimum;
  const due = Math.max(est.is, minimum);
  /** @type {Row[]} */
  const passage = [HEAD('I. Résultat net comptable', 2), { label: 'Bénéfice net', v: [Math.max(0, cpc.result), null] }, { label: 'Perte nette', v: [null, Math.max(0, -cpc.result)] }];
  for (const [title, side, current] of /** @type {[string, 'add' | 'less', boolean][]} */ ([['II. Réintégrations fiscales courantes', 'add', true], ['Réintégrations fiscales non courantes', 'add', false], ['III. Déductions fiscales courantes', 'less', true], ['Déductions fiscales non courantes', 'less', false]])) {
    const list = adj.filter((x) => x.side === side && x.current === current);
    const t = r2(list.reduce((s, x) => s + x.amount, 0));
    passage.push({ label: title, v: side === 'add' ? [t, null] : [null, t], k: 'sub' }, ...list.map((x) => ({ label: x.label, v: side === 'add' ? [x.amount, null] : [null, x.amount] })));
  }
  passage.push(
    { label: 'TOTAL', v: [r2(Math.max(0, cpc.result) + sumOf('add')), r2(Math.max(0, -cpc.result) + sumOf('less'))], k: 'total' },
    { label: 'IV. Résultat brut fiscal (bénéfice ou déficit)', v: [Math.max(0, gross), Math.max(0, -gross)], k: 'sub' },
    { label: 'V. Reports déficitaires imputés', v: [null, used] },
    { label: 'VI. Résultat net fiscal (bénéfice ou déficit)', v: [Math.max(0, fiscal), Math.max(0, -fiscal)], k: 'total' },
    { label: 'VIII. Cumul des déficits fiscaux restant à reporter', v: [null, r2(data.deficits - used + Math.max(0, -gross))] },
  );

  // ---- fixed assets, depreciation, provisions, VAT
  const mv = movements(entries, from, to);
  const moves = (/** @type {string[]} */ p, /** @type {'opening' | 'debit' | 'credit' | 'closing'} */ k) => r2(mv.filter((r) => has(r.account, p)).reduce((s, r) => s + r[k], 0));
  const immo = fixedRows(4, (p) => [moves(p, 'opening'), moves(p, 'debit'), moves(p, 'credit'), moves(p, 'closing')]);
  const depr = fixedRows(4, (p) => {
    const d = p.map((x) => `28${x.slice(1)}`);
    return [r2(-moves(d, 'opening')), moves(d, 'credit'), moves(d, 'debit'), r2(-moves(d, 'closing'))];
  });
  /** @type {[string, string[]][]} */
  const provisions = [['Provisions pour dépréciation de l’actif immobilisé', ['29']], ['Provisions réglementées', ['135']], ['Provisions durables pour risques et charges', ['15']], ['Provisions pour dépréciation de l’actif circulant', ['39']], ['Autres provisions pour risques et charges', ['45']], ['Provisions pour dépréciation des comptes de trésorerie', ['59']]];
  const provRows = provisions.map(([label, p]) => ({ label, v: [r2(-moves(p, 'opening')), moves(p, 'credit'), moves(p, 'debit'), r2(-moves(p, 'closing'))] }));
  const vat = (/** @type {string[]} */ p, /** @type {number} */ sign) => {
    const declared = r2(sign * entries.filter((e) => e.key.startsWith('vat:') && e.date >= from && e.date <= to).flatMap((e) => e.lines).filter((x) => has(x.account, p)).reduce((s, x) => s + x.credit - x.debit, 0));
    const opening = r2(sign * moves(p, 'opening'));
    const closing = r2(sign * moves(p, 'closing'));
    return [opening, r2(closing - opening + declared), declared, closing];
  };
  const billed = vat(['4455'], -1);
  const costs = vat(['34552'], 1);
  const fixed = vat(['34551'], 1);
  const deductible = add([costs, fixed], 4);
  const shares = data.partners.reduce((s, p) => s + p.shares, 0);
  const fees = new Map();
  for (const e of entries) {
    if (e.date < from || e.date > to) continue;
    const amount = e.lines.filter((x) => /^(6135|6136)/.test(x.account)).reduce((s, x) => s + x.debit - x.credit, 0);
    const who = e.lines.find((x) => x.party)?.party_name || 'Sans fournisseur';
    if (amount) fees.set(who, r2((fees.get(who) || 0) + amount));
  }

  // What the partners decided this year for the result of the year before.
  const decided = entries.find((e) => e.key === `affect:${year - 1}`)?.lines || [];
  const given = (/** @type {string} */ p) => r2(decided.filter((x) => x.account.startsWith(p)).reduce((s, x) => s + x.credit, 0));
  const earned = r2(-moves(['116'], 'opening'));
  const spent = r2(given('114') + given('4465'));
  /** @type {Row[]} */
  const allocation = !decided.length
    ? []
    : [
        { label: 'A. Report à nouveau et résultat de l’exercice précédent', v: [earned], k: 'sub' },
        { label: 'Réserve légale', v: [given('114')] },
        { label: 'Dividendes', v: [given('4465')] },
        { label: 'Report à nouveau', v: [r2(earned - spent)] },
        { label: 'TOTAL B', v: [earned], k: 'total' },
      ];

  /** @type {Table[]} */
  const tables = [
    a.table,
    l.table,
    { id: 'cpc', no: '2', title: 'Compte de produits et charges (hors taxes)', cols: ['Propres à l’exercice', 'Exercices précédents', 'Total de l’exercice', 'Total exercice précédent'], rows: cpc.rows },
    { id: 'passage', no: '3', title: 'Passage du résultat net comptable au résultat net fiscal', cols: ['Montant (+)', 'Montant (-)'], rows: passage },
    { id: 'immobilisations', no: '4', title: 'Immobilisations autres que financières', cols: ['Brut début', 'Augmentations', 'Diminutions', 'Brut fin'], rows: immo },
    { id: 'esg', no: '5', title: 'État des soldes de gestion (E.S.G.)', cols: ['Exercice', 'Exercice précédent'], rows: esg(now, before, data.dividends) },
    { id: 'detail', no: '6', title: 'Détail des postes du C.P.C.', cols: ['Exercice', 'Exercice précédent'], rows: detail(now, before) },
    { id: 'amortissements', no: '8', title: 'Amortissements', cols: ['Cumul début', 'Dotation', 'Sorties', 'Cumul fin'], rows: depr },
    { id: 'provisions', no: '9', title: 'Provisions', cols: ['Début', 'Dotations', 'Reprises', 'Fin'], rows: [...provRows, { label: 'TOTAL', v: add(provRows.map((r) => r.v), 4), k: 'total' }] },
    { id: 'tva', no: '12', title: 'Détail de la taxe sur la valeur ajoutée', cols: ['Solde début', 'Opérations de l’exercice', 'Déclarations de l’exercice', 'Solde fin'], rows: [{ label: 'A. T.V.A. facturée', v: billed }, { label: 'B. T.V.A. récupérable', v: deductible, k: 'sub' }, { label: 'sur charges', v: costs }, { label: 'sur immobilisations', v: fixed }, { label: 'C. T.V.A. due ou crédit de T.V.A. (A-B)', v: billed.map((x, i) => r2(x - deductible[i])), k: 'total' }] },
    { id: 'capital', no: '13', title: 'Répartition du capital social', cols: ['CIN / IF', 'Nombre de titres', 'Valeur nominale', 'Montant', 'Part %'], rows: [...data.partners.map((p) => ({ label: p.name, v: [p.id_number, p.shares, p.nominal, r2(p.shares * p.nominal), shares ? r2((p.shares * 100) / shares) : 0] })), { label: 'TOTAL', v: [null, shares, null, r2(data.partners.reduce((s, p) => s + p.shares * p.nominal, 0)), null], k: 'total' }] },
    { id: 'affectation', no: '14', title: 'Affectation des résultats intervenue au cours de l’exercice', cols: ['Montant'], rows: allocation },
    { id: 'dotations', no: '16', title: 'Dotations aux amortissements relatifs aux immobilisations', cols: ['Date d’entrée', 'Prix d’acquisition', 'Amortissements antérieurs', 'Taux %', 'Dotation de l’exercice', 'Cumul'], rows: assetList.filter((x) => x.date <= to).map((x) => ({ label: `${x.label}${x.ref ? ` (${x.ref})` : ''}`, v: [x.date.split('-').reverse().join('/'), x.value, depreciated(x, year - 1), x.rate, r2(depreciated(x, year) - depreciated(x, year - 1)), depreciated(x, year)] })) },
    { id: 'honoraires', no: 'Annexe', title: 'Honoraires et rémunérations versés à des tiers (6135, 6136)', cols: ['Montant de l’exercice'], rows: [...fees].map(([label, x]) => ({ label, v: [x] })) },
  ];

  // Legal reserve: 5% of the profit left after earlier losses, up to a fifth of the capital (DOC, article 1038).
  const capital = pickBal(now, ['1111'], -1);
  const reserve = pickBal(now, ['114'], -1);
  const carried = pickBal(now, ['116'], -1);
  const legal = r2(Math.max(0, Math.min((cpc.result + Math.min(0, carried)) * 0.05, capital * 0.2 - reserve)));

  const known = [...ASSETS_FIXED, ...ASSETS_CURRENT].flatMap(([, items]) => items.flatMap(([, g, d]) => [...g, ...d])).concat(ASSETS_CASH.flatMap(([, g, d]) => [...g, ...d]), [...LIABILITIES_PERMANENT, ...LIABILITIES_CURRENT].flatMap(([, items]) => items.flatMap(([, p]) => p)), LIABILITIES_CASH.flatMap(([, p]) => p));
  const paid = r2(balance(entries.filter((e) => e.key !== `is:${year}`), from, to).filter((r) => r.account.startsWith('3453')).reduce((s, r) => s + r.closing, 0));
  return {
    tables,
    to_complete: ['7 Biens en crédit-bail', '10 Plus ou moins-values sur cessions', '11 Titres de participation', '15 Encouragements à l’investissement', '17 Plus-values de fusion', '18 Intérêts des emprunts', '19 Locations et baux', '20 Détail des stocks'],
    check: { assets: a.total, liabilities: l.total, balanced: a.total === l.total, unplaced: [...placed(now).keys()].filter((x) => /^[1-5]/.test(x) && !has(x, known)) },
    tax: { result: cpc.result, gross, used, fiscal, base: cpc.base, is: est.is, minimum, due, booked: taxBooked, advances: paid, left: r2(due - paid), next_advance: r2(due / 4) },
    approval: { result: cpc.result, carried, capital, legal, available: r2(cpc.result + carried) },
  };
}
