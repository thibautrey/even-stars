# Even Stars - Plan d'Implémentation

## État Actuel

### ✅ Validé sur les lunettes
- [x] Mode sûr avec 1 seul container image
- [x] Image test X+dot (PNG bytes) s'affiche correctement
- [x] Container texte fonctionne
- [x] Bridge SDK initialisé

### 🔧 En cours
- [ ] Rendu sky chart sur les lunettes

### ❌ Non résolu
- Le sky chart généré par `renderSkyToBuffer` ne s'affiche pas
- Hypothèse : problème de format/timing/conversion

---

## Stratégie de Progression

### Étape 1 ✅ - Test simple validé
- Image PNG basique (X + point)
- **Résultat** : ✅ Fonctionne

### Étape 2 🔄 - Sky simplifié direct
- Rester en mode sûr
- Rester en single image
- Dessiner quelques étoiles directement avec les coordonnées calculées
- Pas de `renderSkyToBuffer` complexe
- **Objectif** : valider que le pipeline image + calcul coordonnes fonctionne

### Étape 3 - Rendu intermédiaire
- Ajouter constellations simples
- Puis lentement réintroduire `renderSkyToBuffer`

### Étape 4 - UI normale
- Retirer safe mode flags
- Layout dual image
- Rendu complet

---

## Tâches Techniques

1. [ ] Modifier `sendSafeModeTestImageOnce()` pour dessiner 5-10 étoiles brillantes
2. [ ] Utiliser `getStarHorizontalCoords()` pour calculer positions réelles
3. [ ] Dessiner sur canvas 100x80 (taille actuelle du container)
4. [ ] Valider affichage
5. [ ] Si ça marche : ajouter plus d'étoiles progressivement

---

## Configuration Actuelle (bridge.ts)

```typescript
const SAFE_MODE_GLASSES_UI = true;
const SAFE_MODE_SINGLE_IMAGE_LAYOUT = true;
const SAFE_MODE_SEND_TEST_IMAGE = true;
const SAFE_MODE_DIRECT_STARTUP_IMAGE = true;
```

---

## Notes

- Le container image actuel : 100x80 pixels
- RENDER_INTERVAL : 250ms (~4 FPS)
- Format image : PNG bytes via `updateImageRawData`
