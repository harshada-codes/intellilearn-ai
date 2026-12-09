import { Card, Notice, ResponsiveTable } from "@/components/ui/primitives";

// Aggregate results from the 2024/25 → 2025/26 Granada research holdout.
const results = [
  { model: "Training-mean baseline", mae: 15.830527, rmse: 20.107384, r2: -0.008984 },
  { model: "Linear Regression", mae: 14.350249, rmse: 19.078643, r2: 0.091619 },
  { model: "Random Forest Regressor", mae: 14.420531, rmse: 19.445216, r2: 0.056377 },
  { model: "Gradient Boosting Regressor", mae: 14.349929, rmse: 19.487298, r2: 0.052288 },
];

export function ResearchEvaluation() {
  return <Card title="Research Model Evaluation">
    <Notice>Granada research benchmark only. SPPU validation is pending, and the experimental model is unavailable for Student predictions.</Notice>
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      <div className="sm:col-span-2">
        <dt className="font-semibold">Dataset</dt>
        <dd className="text-muted">University of Granada, Software Development, 155 undergraduates. {" "}
          <a className="ui-link" href="https://zenodo.org/records/23403842">Zenodo v1 · DOI 10.5281/zenodo.23403842</a>{" · "}
          <a className="ui-link" href="https://creativecommons.org/licenses/by-nc-nd/4.0/">CC BY-NC-ND 4.0</a>
        </dd>
      </div>
      <div>
        <dt className="font-semibold">Training · 2024/25</dt>
        <dd className="text-muted">73 students</dd>
      </div>
      <div>
        <dt className="font-semibold">Testing · 2025/26</dt>
        <dd className="text-muted">72 of 82 students evaluated. Ten had no final grade.</dd>
      </div>
    </dl>
    <p className="text-sm"><strong>Preferred experimental model:</strong> Linear Regression had the lowest RMSE and highest R² on the later cohort.</p>
    <ResponsiveTable caption="Granada held-out research results. MAE and RMSE use grade points on a 0–100 scale."
      headings={["Model", "MAE (points)", "RMSE (points)", "R²"]}>
      {results.map(({ model, mae, rmse, r2 }) => <tr key={model} role="row">
        <th role="rowheader" scope="row" className="font-semibold">{model}</th>
        <td role="cell" className="tabular-nums"><span className="lg:hidden" aria-hidden="true">MAE (points) </span>{mae.toFixed(4)}</td>
        <td role="cell" className="tabular-nums"><span className="lg:hidden" aria-hidden="true">RMSE (points) </span>{rmse.toFixed(4)}</td>
        <td role="cell" className="tabular-nums"><span className="lg:hidden" aria-hidden="true">R² </span>{r2.toFixed(4)}</td>
      </tr>)}
    </ResponsiveTable>
    <p className="text-sm text-muted"><strong>Method and limits.</strong> The first four numbered lab slots supplied attendance rates. The target was the semester-end course grade rescaled to 0–100. Grade-release timing was unavailable, so assessment marks were excluded. The study covers one course and one later test cohort, with modest predictive signal and possible overlap between cohorts because student IDs are cohort-local.</p>
  </Card>;
}
