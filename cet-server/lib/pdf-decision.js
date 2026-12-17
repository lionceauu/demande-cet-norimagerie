// Ajoute au PDF d'une demande une page « Décision de la Direction » (partie RH), une fois la demande
// acceptée ou refusée. Le PDF d'origine envoyé par le salarié n'est pas modifié dans le stockage :
// la page est ajoutée à la volée quand le PDF est consulté ou téléchargé depuis le tableau de bord.
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const LOGO = fs.readFileSync(path.join(__dirname, '..', 'public', 'logo.png'));
const C = {
  texte: rgb(0.122, 0.149, 0.2), doux: rgb(0.353, 0.388, 0.459), trait: rgb(0.867, 0.882, 0.91),
  marine: rgb(0.133, 0.208, 0.478), fond: rgb(0.949, 0.957, 0.969),
  vert: rgb(0.118, 0.42, 0.247), rouge: rgb(0.639, 0.141, 0.11),
};
const dt = iso => iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).replace(' ', ' à ') : '';

/**
 * @param {Buffer} pdfOrigine  PDF envoyé par le salarié
 * @param {object} d           demande (avec d.decision)
 * @param {string} [fonction]  fonction de la personne qui a décidé
 * @returns {Promise<Buffer>}
 */
async function ajouterDecision(pdfOrigine, d, fonction) {
  const doc = await PDFDocument.load(pdfOrigine);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const gras = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await doc.embedPng(LOGO);

  // Les polices standard PDF ne couvrent pas tous les caractères (flèches, emojis…) : on les remplace
  const propre = (s, f = normal) => [...String(s ?? '').replace(/→/g, 'au').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ')]
    .map(ch => { try { f.encodeText(ch); return ch; } catch { return '?'; } }).join('').trim();
  // Découpe un texte en lignes de largeur maximale
  const lignes = (s, f, taille, largeur) => {
    const mots = propre(s, f).split(' '); const res = []; let l = '';
    for (const m of mots) {
      const essai = l ? l + ' ' + m : m;
      if (f.widthOfTextAtSize(essai, taille) <= largeur || !l) l = essai; else { res.push(l); l = m; }
    }
    if (l) res.push(l);
    return res;
  };

  const p = doc.addPage([595.28, 841.89]); // A4
  const M = 48, W = 595.28 - 2 * M;
  let y = 841.89 - M;
  const texte = (s, x, yy, f = normal, taille = 10, couleur = C.texte) => p.drawText(propre(s, f), { x, y: yy, size: taille, font: f, color: couleur });

  // En-tête : logo + n° de demande, filet marine
  const hLogo = 40, lLogo = hLogo * logo.width / logo.height;
  p.drawImage(logo, { x: M, y: y - hLogo, width: lLogo, height: hLogo });
  const ref = `Demande n° ${d.numero}`;
  texte(ref, M + W - gras.widthOfTextAtSize(propre(ref, gras), 10), y - 24, gras, 10, C.doux);
  y -= hLogo + 14;
  p.drawRectangle({ x: M, y, width: W, height: 2.5, color: C.marine });

  y -= 30;
  texte('PARTIE RÉSERVÉE AUX RESSOURCES HUMAINES', M, y, gras, 8.5, C.doux);
  y -= 22;
  texte('Décision de la Direction', M, y, gras, 18);
  y -= 30;

  // Rappel de la demande
  const rappel = [
    ['Salarié', d.demandeur],
    ['Type de demande', d.type === 'Utilisation' ? 'Utilisation du CET' : 'Versement sur le CET'],
    ['Nombre de jours', `${d.jours} jour${d.jours > 1 ? 's' : ''}`],
    ...(d.poste ? [['Poste / Fonction', d.poste]] : []),
    ...(d.site ? [['Site principal', d.site]] : []),
    ['Demande reçue le', dt(d.creeLe)],
  ];
  p.drawLine({ start: { x: M, y: y + 12 }, end: { x: M + W, y: y + 12 }, thickness: 0.8, color: C.trait });
  for (const [l, v] of rappel) {
    texte(l, M, y, normal, 10, C.doux);
    texte(v, M + 170, y, gras, 10);
    y -= 10;
    p.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 0.8, color: C.trait });
    y -= 14;
  }

  // Encadré de la décision
  const ok = d.decision.statut === 'acceptee';
  const couleur = ok ? C.vert : C.rouge;
  const motifTitre = ok ? 'Commentaire' : 'Motif du refus';
  const motifLignes = d.decision.motif ? lignes(d.decision.motif, normal, 10.5, W - 40) : [];
  const hBoite = 92 + (motifLignes.length ? 26 + motifLignes.length * 15 : 0);
  y -= 12;
  p.drawRectangle({ x: M, y: y - hBoite, width: W, height: hBoite, color: C.fond });
  p.drawRectangle({ x: M, y: y - hBoite, width: 4, height: hBoite, color: couleur });
  let yb = y - 30;
  // Case cochée + libellé
  p.drawRectangle({ x: M + 20, y: yb - 3, width: 15, height: 15, borderColor: couleur, borderWidth: 1.5, color: rgb(1, 1, 1) });
  p.drawLine({ start: { x: M + 23, y: yb + 4 }, end: { x: M + 26.5, y: yb }, thickness: 2, color: couleur });
  p.drawLine({ start: { x: M + 26.5, y: yb }, end: { x: M + 32.5, y: yb + 9 }, thickness: 2, color: couleur });
  texte(ok ? 'DEMANDE ACCEPTÉE' : 'DEMANDE REFUSÉE', M + 46, yb, gras, 15, couleur);
  yb -= 28;
  texte('Décision prise par', M + 20, yb, normal, 10, C.doux);
  texte(d.decision.par + (fonction ? `, ${fonction}` : ''), M + 150, yb, gras, 10);
  yb -= 18;
  texte('Le', M + 20, yb, normal, 10, C.doux);
  texte(dt(d.decision.le), M + 150, yb, gras, 10);
  if (motifLignes.length) {
    yb -= 26;
    texte(motifTitre, M + 20, yb, gras, 10);
    for (const l of motifLignes) { yb -= 15; texte(l, M + 20, yb, normal, 10.5); }
  }
  y -= hBoite + 34;

  // Visa RH (à compléter à la main si besoin)
  texte('Visa des Ressources Humaines', M, y, gras, 10);
  y -= 16;
  texte('Nom, date et signature', M, y, normal, 9, C.doux);
  y -= 46;
  p.drawLine({ start: { x: M, y }, end: { x: M + W / 2 - 10, y }, thickness: 0.8, color: C.texte });

  // Pied de page
  p.drawLine({ start: { x: M, y: M + 14 }, end: { x: M + W, y: M + 14 }, thickness: 0.8, color: C.trait });
  texte(`Page complétée automatiquement par le tableau de bord CET Norimagerie le ${dt(d.decision.le)}.`, M, M, normal, 8, C.doux);

  return Buffer.from(await doc.save());
}

module.exports = { ajouterDecision };
