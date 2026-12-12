export function renderRulesView() {
  return `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 fade-in">
      <div class="t-card rounded-2xl p-5 space-y-4">
        <h2 class="text-base font-bold">Fonctionnement HEIG-VD / HES-SO</h2>
        <ul class="text-xs sm:text-sm space-y-2 list-disc pl-5" style="color: var(--text-muted);">
          <li><strong style="color: var(--text-main);">Échelle suisse (1.0 à 6.0) :</strong> La note minimale de suffisance est 4.0, arrondie au dixième.</li>
          <li><strong style="color: var(--text-main);">Semestres par année :</strong> jusqu'à 3 semestres (S1/S2 + un semestre d'été HES d'été possible), avec calcul des moyennes/ECTS incluant tous les semestres de l'année.</li>
          <li><strong style="color: var(--text-main);">Validation par module :</strong> Un module est acquis si sa moyenne finale est ≥ 4.0 <em>et</em> qu'aucune unité ne se trouve sous le seuil de compensation (généralement 3.0).</li>
          <li><strong style="color: var(--text-main);">Remédiation & Répétition :</strong> Une moyenne entre 3.5 et 3.9 ouvre droit à la remédiation ; en dessous de 3.5, le module doit être répété.</li>
          <li><strong style="color: var(--text-main);">Pondérations GAPS :</strong> Chaque catégorie (Laboratoires, Cours) est arrondie au dixième avant d'être pondérée dans l'unité. La note finale du module est ensuite arrondie au <strong style="color: var(--text-main);">demi-point (0.5)</strong> : une moyenne exacte <code class="font-mono">&gt;= 3.75</code> arrondit à <code class="font-mono">4.0</code> (module validé, si aucune unité n'est sous 3.0).</li>
          <li><strong style="color: var(--text-main);">Crédits ECTS :</strong> 180 ECTS pour le Bachelor (60 ECTS/an à plein temps), octroyés en bloc à la réussite du module.</li>
        </ul>
      </div>

      <div class="t-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 class="text-base font-bold">Sauvegarde & Données locales</h2>
          <p class="text-xs sm:text-sm mt-1 leading-relaxed" style="color: var(--text-muted);">
            Tout est sauvegardé automatiquement dans votre navigateur (<code class="font-mono">localStorage</code>). Exportez un fichier JSON pour sauvegarder ou transférer vos notes.
          </p>
          <div class="mt-4 grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
            <button type="button" data-action="export-json" class="t-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold">↓ Exporter JSON</button>
            <button type="button" data-action="trigger-import" class="t-btn-subtle px-4 py-2.5 rounded-xl text-xs font-semibold">↑ Importer JSON</button>
            <button type="button" data-action="confirm-reset-data" class="px-4 py-2.5 rounded-xl text-xs font-semibold" style="background-color: var(--bad-soft); color: var(--bad);">
              Réinitialiser à vide (S1–S6)
            </button>
          </div>
        </div>

        <div class="t-nested rounded-xl p-3 text-xs leading-relaxed" style="color: var(--text-muted);">
          Les préférences d'affichage (thème, semestre actif, accordéons, vue) sont mémorisées localement.
        </div>
      </div>
    </div>
  `;
}
