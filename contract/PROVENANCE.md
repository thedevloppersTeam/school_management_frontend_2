# Contrat épinglé de l'API du serveur

`openapi.json` est une copie, octet pour octet, du contrat produit par le serveur
(ADR-007 § 2 : le frontend garde une copie épinglée du contrat, en génère ses
validateurs et valide chaque réponse avant usage). Ne pas la modifier à la main.

- Dépôt d'origine : `school_management_server`
- Chemin d'origine : `contract/openapi.json`
- Commit serveur : `0bffd26358c856343e7eded3169b7d9179cee995`
- SHA-256 de la copie : `6bfc8e864c24a89537963a8406a3caff770eaaf484f8abd18202778918ae21c3`

## Mettre à jour

1. Copier le fichier du serveur au commit voulu, en conservant les octets.
   Depuis Git Bash : `git -C <serveur> show <commit>:contract/openapi.json > contract/openapi.json`.
   Depuis PowerShell, ne pas utiliser `>` (il réécrit fins de ligne et encodage) :
   `cmd /c "git -C <serveur> show <commit>:contract/openapi.json > contractopenapi.json"`.
2. Vérifier que la copie est identique au serveur, puis reporter ici le commit et le SHA-256 :
   `git -C <serveur> show <commit>:contract/openapi.json | sha256sum` et `sha256sum contract/openapi.json`
   doivent donner la même valeur. (`.gitattributes` interdit toute conversion des fins de ligne de la copie.)
3. Régénérer : `npm ci --prefix tools/contract` (une fois), puis `npm run contract:generate`.
4. Commiter ensemble la copie, ce fichier et `lib/api/menfp/contract.gen.ts`.

La CI régénère le fichier et échoue s'il diffère de la version commitée.
