# Paie Bento : exemples de calcul à valider

Cinq bulletins de **décembre 2026** calculés ligne par ligne. Chacun est aussi un test automatique (`PayrollGoldenTest`, bento-api) : le moteur doit retrouver ces montants au centime près. Un script Python indépendant du moteur Java a produit les montants attendus.

**Statut : chaque exemple est `[À VALIDER PAR L'EXPERT-COMPTABLE]`.**

## Hypothèses communes

Les exemples utilisent les taux ci-dessous. Ceux marqués `[À VÉRIFIER]` ne sont pas encore confirmés par un texte officiel : dans Bento, leur valeur reste vide (NULL) et le calcul est refusé tant qu'ils ne sont pas renseignés. Seuls les tests utilisent les valeurs "candidates" ci-dessous, relevées sur des sites secondaires.

| Paramètre | Valeur utilisée | Statut | Source |
|---|---|---|---|
| CNSS prestations sociales, part salariale | 4,48 % | [À VÉRIFIER] | sites secondaires |
| CNSS prestations sociales, part patronale | 8,98 % | [À VÉRIFIER] | sites secondaires |
| Plafond mensuel CNSS | 6 000,00 | [À VÉRIFIER] | sites secondaires |
| AMO salariale / patronale | 2,26 % / 2,26 % | [À VÉRIFIER] | sites secondaires |
| AMO solidarité (patronale) | 1,85 % | Confirmé | cnss.ma (art. 114 loi 65-00) |
| Allocations familiales (patronale) | 6,40 % | [À VÉRIFIER] | sites secondaires |
| Taxe de formation professionnelle (patronale) | 1,60 % | [À VÉRIFIER] | sites secondaires |
| Frais professionnels | 35 % si brut annuel ≤ 78 000, sinon 25 % ; plafond 35 000 par an | Confirmé | CGI 2026, art. 59-I-A |
| Barème IR annuel | 0 % jusqu'à 40 000 ; 10 % ; 20 % ; 30 % ; 34 % jusqu'à 180 000 ; 37 % | Confirmé | CGI 2026, art. 73-I |
| Réduction pour charges de famille | 600 par personne et par an, 3 600 au plus | Confirmé | CGI 2026, art. 74-I (LF 2026) ; NC 737 |
| Prime d'ancienneté | 5 % (2 ans), 10 % (5), 15 % (12), 20 % (20), 25 % (25) | [À VÉRIFIER] | Code du travail art. 350, via sites secondaires |
| Majoration des heures supplémentaires | +25 %, +50 %, +100 % | [À VÉRIFIER] | Code du travail art. 201, via sites secondaires |
| Durée légale mensuelle | 191 h | [À VÉRIFIER] | Code du travail art. 184, via sites secondaires |

Règles de calcul, choisies par défaut et à confirmer également :

- **Arrondi** : chaque ligne est arrondie au centime (demi supérieur). L'art. 167 du CGI arrondit les bases et l'impôt à la dizaine ou au dirham supérieur pour les déclarations ; il n'est pas appliqué ligne par ligne sur le bulletin.
- **Mois incomplet** : prorata en jours calendaires (jours de présence / jours du mois), y compris pour les primes récurrentes.
- **Absence non payée** : salaire de base / jours du mois, par jour.
- **Ancienneté** : années complètes au dernier jour du mois, depuis la date d'ancienneté (sinon la date d'embauche). Le taux s'applique au salaire de base effectivement gagné.
- **Taux horaire** : salaire de base / durée légale mensuelle.
- **IR mensuel** : barème annuel appliqué au net imposable × 12, divisé par 12 ; la réduction familiale (annuelle / 12) ne peut pas dépasser l'IR brut.
- **CNSS** : sur le brut soumis, plafonné. **AMO, allocations familiales et TFP** : sur le brut soumis sans plafond.

## G1. Salarié au voisinage du SMIG, IR nul `[À VALIDER PAR L'EXPERT-COMPTABLE]`

**Données**

- Salaire de base mensuel : 3 422,72
- Embauche : 01/06/2025 (1 an d'ancienneté au 31/12/2026, sous le seuil de 2 ans)
- Personnes à charge : 0
- Mois complet, aucun élément variable

**Calcul**

| Rubrique | Calcul | Montant |
|---|---|---:|
| Salaire de base | 3422.72 × 31/31 | 3 422,72 |
| **= Brut imposable** |  | **3 422,72** |
| CNSS salarié | 3422.72 × 4,48 % | 153,34 |
| AMO salarié | 3422.72 × 2,26 % | 77,35 |
| Frais professionnels | min(3422.72 × 35.00%, 2916.67) | 1 197,95 |
| **= Net imposable** | 3422.72 − 1197.95 − 153.34 − 77.35 | **1 994,08** |
| IR brut | barème(1994.08 × 12 = 23928.96) ÷ 12 | 0,00 |
| IR retenu |  | 0,00 |
| **= Net à payer** | 3422.72 + 0 − 153.34 − 77.35 − 0.00 − 0 | **3 192,03** |
| CNSS patronale | 3422.72 × 8,98 % | 307,36 |
| AMO patronale | 3422.72 × 2,26 % | 77,35 |
| AMO solidarité | 3422.72 × 1,85 % | 63,32 |
| Prestations familiales | 3422.72 × 6,40 % | 219,05 |
| TFP | 3422.72 × 1,60 % | 54,76 |
| **= Total patronal** |  | **721,84** |

Net à payer : **3 192,03**. Coût patronal en plus du brut : **721,84**.

## G2. Cadre moyen, 3 personnes à charge, ancienneté 5 % `[À VALIDER PAR L'EXPERT-COMPTABLE]`

**Données**

- Salaire de base mensuel : 8 000,00
- Embauche : 01/09/2023 (3 ans d'ancienneté)
- Personnes à charge : 3
- Mois complet, aucun élément variable

**Calcul**

| Rubrique | Calcul | Montant |
|---|---|---:|
| Salaire de base | 8000.00 × 31/31 | 8 000,00 |
| Prime d'ancienneté (3 ans) | 8000.00 × 5.00% | 400,00 |
| **= Brut imposable** |  | **8 400,00** |
| CNSS salarié | 6000 × 4,48 % | 268,80 |
| AMO salarié | 8400.00 × 2,26 % | 189,84 |
| Frais professionnels | min(8400.00 × 25.00%, 2916.67) | 2 100,00 |
| **= Net imposable** | 8400.00 − 2100.00 − 268.80 − 189.84 | **5 841,36** |
| IR brut | barème(5841.36 × 12 = 70096.32) ÷ 12 | 334,94 |
| Réduction charges de famille (3) | min(3 × 600, 3 600) ÷ 12, ≤ IR brut | 150,00 |
| IR retenu |  | 184,94 |
| **= Net à payer** | 8400.00 + 0 − 268.80 − 189.84 − 184.94 − 0 | **7 756,42** |
| CNSS patronale | 6000 × 8,98 % | 538,80 |
| AMO patronale | 8400.00 × 2,26 % | 189,84 |
| AMO solidarité | 8400.00 × 1,85 % | 155,40 |
| Prestations familiales | 8400.00 × 6,40 % | 537,60 |
| TFP | 8400.00 × 1,60 % | 134,40 |
| **= Total patronal** |  | **1 556,04** |

Net à payer : **7 756,42**. Coût patronal en plus du brut : **1 556,04**.

## G3. Cadre au-dessus du plafond CNSS, 8 personnes à charge (réduction plafonnée), indemnité non imposable `[À VALIDER PAR L'EXPERT-COMPTABLE]`

**Données**

- Salaire de base mensuel : 25 000,00
- Embauche : 01/03/2013 (13 ans d'ancienneté)
- Personnes à charge déclarées : 8 (la réduction est plafonnée à 3 600 DH par an)
- Indemnité de transport mensuelle : 500,00, non imposable et non soumise à la CNSS
- Mois complet

**Calcul**

| Rubrique | Calcul | Montant |
|---|---|---:|
| Salaire de base | 25000.00 × 31/31 | 25 000,00 |
| Prime d'ancienneté (13 ans) | 25000.00 × 15.00% | 3 750,00 |
| Indemnité de transport | 500 | 500,00 |
| **= Brut imposable** |  | **28 750,00** |
| CNSS salarié | 6000 × 4,48 % | 268,80 |
| AMO salarié | 28750.00 × 2,26 % | 649,75 |
| Frais professionnels | min(28750.00 × 25.00%, 2916.67) | 2 916,67 |
| **= Net imposable** | 28750.00 − 2916.67 − 268.80 − 649.75 | **24 914,78** |
| IR brut | barème(24914.78 × 12 = 298977.36) ÷ 12 | 6 935,14 |
| Réduction charges de famille (8) | min(8 × 600, 3 600) ÷ 12, ≤ IR brut | 300,00 |
| IR retenu |  | 6 635,14 |
| **= Net à payer** | 28750.00 + 500.00 − 268.80 − 649.75 − 6635.14 − 0 | **21 696,31** |
| CNSS patronale | 6000 × 8,98 % | 538,80 |
| AMO patronale | 28750.00 × 2,26 % | 649,75 |
| AMO solidarité | 28750.00 × 1,85 % | 531,88 |
| Prestations familiales | 28750.00 × 6,40 % | 1 840,00 |
| TFP | 28750.00 × 1,60 % | 460,00 |
| **= Total patronal** |  | **4 020,43** |

Net à payer : **21 696,31**. Coût patronal en plus du brut : **4 020,43**.

## G4. Embauche en cours de mois et heures supplémentaires `[À VALIDER PAR L'EXPERT-COMPTABLE]`

**Données**

- Salaire de base mensuel : 6 000,00
- Embauche : 16/12/2026 (16 jours sur 31)
- Personnes à charge : 1
- Heures supplémentaires : 10 h à +25 %, 4 h à +50 %

**Calcul**

| Rubrique | Calcul | Montant |
|---|---|---:|
| Salaire de base | 6000.00 × 16/31 | 3 096,77 |
| Heures sup. +25 % | 31.41 × 1.25 × 10 h | 392,63 |
| Heures sup. +50 % | 31.41 × 1.50 × 4 h | 188,46 |
| **= Brut imposable** |  | **3 677,86** |
| CNSS salarié | 3677.86 × 4,48 % | 164,77 |
| AMO salarié | 3677.86 × 2,26 % | 83,12 |
| Frais professionnels | min(3677.86 × 35.00%, 2916.67) | 1 287,25 |
| **= Net imposable** | 3677.86 − 1287.25 − 164.77 − 83.12 | **2 142,72** |
| IR brut | barème(2142.72 × 12 = 25712.64) ÷ 12 | 0,00 |
| Réduction charges de famille (1) | min(1 × 600, 3 600) ÷ 12, ≤ IR brut | 0,00 |
| IR retenu |  | 0,00 |
| **= Net à payer** | 3677.86 + 0 − 164.77 − 83.12 − 0.00 − 0 | **3 429,97** |
| CNSS patronale | 3677.86 × 8,98 % | 330,27 |
| AMO patronale | 3677.86 × 2,26 % | 83,12 |
| AMO solidarité | 3677.86 × 1,85 % | 68,04 |
| Prestations familiales | 3677.86 × 6,40 % | 235,38 |
| TFP | 3677.86 × 1,60 % | 58,85 |
| **= Total patronal** |  | **775,66** |

Net à payer : **3 429,97**. Coût patronal en plus du brut : **775,66**.

## G5. Absences non payées, prime exceptionnelle, avance `[À VALIDER PAR L'EXPERT-COMPTABLE]`

**Données**

- Salaire de base mensuel : 12 000,00
- Embauche : 15/01/2020 (6 ans d'ancienneté)
- Personnes à charge : 2
- 2 jours d'absence non rémunérée
- Prime exceptionnelle imposable : 2 000,00
- Avance sur salaire : 1 500,00

**Calcul**

| Rubrique | Calcul | Montant |
|---|---|---:|
| Salaire de base | 12000.00 × 31/31 | 12 000,00 |
| Absences non rémunérées | 387.10 × 2 j | −774,20 |
| Prime d'ancienneté (6 ans) | 11225.80 × 10.00% | 1 122,58 |
| Prime exceptionnelle |  | 2 000,00 |
| **= Brut imposable** |  | **14 348,38** |
| CNSS salarié | 6000 × 4,48 % | 268,80 |
| AMO salarié | 14348.38 × 2,26 % | 324,27 |
| Frais professionnels | min(14348.38 × 25.00%, 2916.67) | 2 916,67 |
| **= Net imposable** | 14348.38 − 2916.67 − 268.80 − 324.27 | **10 838,64** |
| IR brut | barème(10838.64 × 12 = 130063.68) ÷ 12 | 1 851,80 |
| Réduction charges de famille (2) | min(2 × 600, 3 600) ÷ 12, ≤ IR brut | 100,00 |
| IR retenu |  | 1 751,80 |
| Avance |  | 1 500,00 |
| **= Net à payer** | 14348.38 + 0 − 268.80 − 324.27 − 1751.80 − 1500.00 | **10 503,51** |
| CNSS patronale | 6000 × 8,98 % | 538,80 |
| AMO patronale | 14348.38 × 2,26 % | 324,27 |
| AMO solidarité | 14348.38 × 1,85 % | 265,45 |
| Prestations familiales | 14348.38 × 6,40 % | 918,30 |
| TFP | 14348.38 × 1,60 % | 229,57 |
| **= Total patronal** |  | **2 276,39** |

Net à payer : **10 503,51**. Coût patronal en plus du brut : **2 276,39**.

## Ce que l'expert-comptable doit confirmer

1. Les taux marqués `[À VÉRIFIER]`, avec la référence officielle de chacun (circulaire CNSS, décret, article du Code du travail).
2. Les règles d'arrondi, de prorata et d'absence ci-dessus.
3. L'assiette de la prime d'ancienneté : le moteur prend le salaire de base gagné seulement, sans les primes récurrentes imposables.
4. Le traitement d'une indemnité non imposable (G3) : hors brut imposable, hors CNSS et AMO, ajoutée au net.
5. Les montants de chaque exemple ci-dessus.
