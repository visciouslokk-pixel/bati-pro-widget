# Bâti Pro · widget Grist

Interface HTML d’accueil. Le widget reçoit la synthèse calculée d’un secteur via `grist.onRecords` avec le niveau « Lire la table sélectionnée ». Le document et ses données restent dans Grist.

L’hôte Grist et le chemin du document peuvent être fournis au widget dans le fragment `#doc=` de son URL. GitHub Pages reçoit et sert les fichiers statiques. Le fragment ne fait pas partie de la requête HTTP.

`grist-plugin-api.js` provient de la distribution officielle Grist.
