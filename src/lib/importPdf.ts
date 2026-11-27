// Lecture d'une liste d'élèves au format PDF (liste éditée par la plateforme) → TableauBrut.
import type { TableauBrut } from './importEleves';

const VERSION_PDFJS = '3.11.174';
const URL_PDFJS = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${VERSION_PDFJS}/build/pdf.min.js`;
const URL_WORKER = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${VERSION_PDFJS}/build/pdf.worker.min.js`;

const ENTETE_PDF: string[] = ['Matricule', 'Nom et prénoms', 'Sexe', 'Date de naissance', 'Lieu de naissance'];

// N° · Matricule · NOM Prénoms · Sexe · JJ/MM/AAAA · Lieu
const LIGNE_ELEVE = /^\d+\s+([A-Za-z0-9]{6,})\s+(.+?)\s+([MF])\s+(\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\s*(.*)$/i;

export function tableauDepuisLignesPdf(lignes: string[]): TableauBrut {
  const lignesEleves: string[][] = [];
  for (const brute of lignes) {
    const m = LIGNE_ELEVE.exec(brute.replace(/\s+/g, ' ').trim());
    if (m) lignesEleves.push([m[1], m[2], m[3].toUpperCase(), m[4], m[5].trim()]);
  }
  return lignesEleves.length > 0 ? [ENTETE_PDF, ...lignesEleves] : [];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let chargement: Promise<any> | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function chargerPdfJs(): Promise<any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  if (w.pdfjsLib) return Promise.resolve(w.pdfjsLib);
  if (!chargement) {
    chargement = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = URL_PDFJS;
      s.onload = () => {
        if (!w.pdfjsLib) {
          chargement = null;
          reject(new Error('Lecteur PDF indisponible.'));
          return;
        }
        w.pdfjsLib.GlobalWorkerOptions.workerSrc = URL_WORKER;
        resolve(w.pdfjsLib);
      };
      s.onerror = () => {
        chargement = null;
        reject(new Error('Impossible de charger le lecteur PDF : vérifiez la connexion Internet.'));
      };
      document.head.appendChild(s);
    });
  }
  return chargement;
}

type Morceau = { str: string; transform: number[]; width: number };

export async function lirePdf(octets: Uint8Array): Promise<TableauBrut> {
  const lib = await chargerPdfJs();
  const doc = await lib.getDocument({ data: octets }).promise;
  const lignes: string[] = [];
  let texteTrouve = false;

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const contenu = await page.getTextContent();
    const morceaux = (contenu.items as Morceau[])
      .filter((it) => typeof it.str === 'string' && it.str.trim() !== '')
      .sort((a, b) => b.transform[5] - a.transform[5]);
    if (morceaux.length > 0) texteTrouve = true;

    // Regrouper les morceaux situés à la même hauteur = une ligne
    const groupes: Morceau[][] = [];
    let yRef = Infinity;
    for (const it of morceaux) {
      const y = it.transform[5];
      if (groupes.length === 0 || Math.abs(y - yRef) > 3) {
        groupes.push([it]);
        yRef = y;
      } else groupes[groupes.length - 1].push(it);
    }
    for (const groupe of groupes) {
      groupe.sort((a, b) => a.transform[4] - b.transform[4]);
      let ligne = '';
      let fin = -Infinity;
      for (const m of groupe) {
        const debut = m.transform[4];
        if (ligne && debut - fin > 1) ligne += ' ';
        ligne += m.str;
        fin = debut + m.width;
      }
      lignes.push(ligne);
    }
  }

  if (!texteTrouve) {
    throw new Error('Ce PDF ne contient pas de texte lisible (scan ou photo). Utilisez la liste PDF éditée par la plateforme.');
  }
  const tableau = tableauDepuisLignesPdf(lignes);
  if (tableau.length === 0) {
    throw new Error('Aucune ligne d’élève reconnue dans ce PDF (colonnes attendues : N°, Matricule, Nom, Prénom(s), Sexe, Date, Lieu).');
  }
  return tableau;
}
