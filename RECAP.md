# Récap des agences (page `recap/`)

Petite appli pour que chaque agence envoie son récap du soir (inscriptions, espèces, chèques, carte, virements),
et que la direction voie les totaux du mois. Elle utilise **le même Firebase et les mêmes comptes que Go Moto**.

- Adresse : la même que Go Moto, suivie de `recap/` (ex. `https://mazouzisouad.github.io/Mazouzi-Souad/recap/`).
- **Propriétaires** (les e-mails écrits dans les règles Firebase) : se connectent avec leur compte Go Moto,
  voient les totaux (**Mes chiffres**) et créent les accès des secrétaires (**Réglages**). Elles ne saisissent rien.
- **Secrétaire** : ne voit que le formulaire de **son** agence. Elle ne peut relire aucun récap ni aucun total,
  et ne peut pas envoyer de récap pour une autre agence (bloqué par les règles Firebase, pas seulement caché).
- Les comptes « direction / secrétariat » de Go Moto **n'ont pas accès** au récap.

## À faire une fois : mettre à jour les règles Firebase (5 minutes)

<https://console.firebase.google.com> → votre projet → **Firestore Database** → onglet **Règles**.
**N'effacez rien d'autre** : vos e-mails de propriétaires doivent rester tels quels.

### 1. Remplacer le bloc « Direction : tout »

Repérez ces 4 lignes (vers le haut) :

```
    // Direction : tout
    match /{document=**} {
      allow read, write: if admin();
    }
```

et remplacez-les par :

```
    // Direction : tout (sauf le récap des agences, réservé aux propriétaires : voir plus bas)
    match /{coll}/{document=**} {
      allow read, write: if admin() && !(coll in ['recap_agences', 'recap_secretaires', 'recap_jours']);
    }
```

### 2. Ajouter le bloc du récap

Repérez la ligne `match /seances/{id} {` (vers la fin) et collez **juste au-dessus** :

```
    // ===== Récap des agences (page recap/) =====
    // Propriétaires : tout. Secrétaire : envoie seulement le récap de SON agence,
    // sans pouvoir relire aucun récap ni aucun total.
    function ficheRecap() { return /databases/$(database)/documents/recap_secretaires/$(email()); }
    function secretaireRecap() { return connecte() && exists(ficheRecap()); }
    function agenceRecap() { return get(ficheRecap()).data.agence; }
    function montantRecap(c) { return request.resource.data[c] is number && request.resource.data[c] >= 0 && request.resource.data[c] <= 999999; }
    function texteRecap(c, max) { return request.resource.data[c] is string && request.resource.data[c].size() <= max; }
    match /recap_agences/{id} {
      allow read: if proprietaire() || secretaireRecap();
      allow write: if proprietaire();
    }
    match /recap_secretaires/{mail} {
      allow get: if connecte() && mail == email();
      allow read, write: if proprietaire();
    }
    match /recap_jours/{id} {
      allow read, write: if proprietaire();
      allow create, update: if secretaireRecap()
        && request.resource.data.keys().hasOnly(['agence', 'date', 'mois', 'inscriptions', 'especes', 'cheques', 'cb', 'virements', 'note', 'par', 'maj'])
        && request.resource.data.agence == agenceRecap()
        && request.resource.data.mois is string && request.resource.data.mois.matches('^[0-9]{4}-[0-9]{2}$')
        && request.resource.data.date is string && request.resource.data.date.matches(request.resource.data.mois + '-[0-9]{2}')
        && id == request.resource.data.agence + '_' + request.resource.data.date
        && request.resource.data.inscriptions is int && request.resource.data.inscriptions >= 0 && request.resource.data.inscriptions <= 999
        && montantRecap('especes') && montantRecap('cheques') && montantRecap('cb') && montantRecap('virements')
        && texteRecap('note', 300) && texteRecap('par', 60)
        && request.resource.data.maj == request.time;
    }
```

### 3. Publier

Cliquez sur **Publier**. Le fichier [`firestore.rules`](firestore.rules) du dépôt contient déjà ces deux changements.

## Utilisation

1. Ouvrez la page `recap/` et connectez-vous avec votre compte Go Moto (propriétaire).
   Les agences **Tremblay** et **Paris 19** se créent toutes seules la première fois.
2. **Réglages → Nouvelle secrétaire** : prénom, e-mail, mot de passe, agence → « Créer son accès ».
3. Donnez-lui l'adresse de la page, son e-mail et son mot de passe.
   Sur téléphone : menu du navigateur → « Ajouter à l'écran d'accueil ».
4. Chaque soir elle remplit son récap. Vous voyez tout dans **Mes chiffres** (mois, agences, détail jour par jour, copie pour Excel).

« Retirer » une secrétaire lui enlève l'accès au récap (son compte de connexion reste dans Firebase → Authentication,
vous pouvez l'y supprimer si besoin). Se déconnecter du récap déconnecte aussi Go Moto sur cet appareil (même compte).
