"use client";

import { useEffect, useRef } from "react";
import { ReportChartCard } from "./ReportChartCard";
import { evidenceValue, type EvidenceSection, type EvidenceTable, type ReportEvidence, type ReportFigure } from "./report-evidence";
import { paintEvidenceFigure, reportFigureHeight } from "./report-figures";

function EvidenceFigure({ figure }: { figure: ReportFigure }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (figure.kind === "chart" || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (ctx) paintEvidenceFigure(ctx, figure, 0, 0, canvas.width);
  }, [figure]);
  return <div className="report-evidence-figure">
    {figure.kind === "chart"
      ? <ReportChartCard chart={figure.chart} />
      : <canvas ref={ref} width={996} height={reportFigureHeight(figure)} role="img" aria-label={figure.title} />}
    <p>{figure.caption}</p>
  </div>;
}

function EvidenceTableView({ table }: { table: EvidenceTable }) {
  return <section className="ai-chart-card">
    <h4>{table.title}</h4>
    {table.rows.length
      ? <div className="ai-report-table-scroll" tabIndex={0} role="region" aria-label={table.title}>
        <table aria-label={table.title}>
          <thead><tr>{table.headers.map(header => <th scope="col" key={header}>{header}</th>)}</tr></thead>
          <tbody>{table.rows.map((row, i) => <tr key={i}>
            {row.map((value, col) => <td key={col}>{evidenceValue(value)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      : <p className="ai-chart-empty">当前范围无记录。</p>}
    {table.note && <p>{table.note}</p>}
  </section>;
}

export function ReportEvidenceSectionView({ section }: { section: EvidenceSection }) {
  return <section>
    <h3>{section.title}</h3>
    {section.note && <p>{section.note}</p>}
    {Boolean(section.figures?.length) && <div className="report-evidence-charts">
      {section.figures?.map((figure, index) => <EvidenceFigure key={index} figure={figure} />)}
    </div>}
    {section.tables?.map((table, index) => <EvidenceTableView key={index} table={table} />)}
  </section>;
}

export function ReportEvidenceView({ evidence }: { evidence: ReportEvidence }) {
  const root=useRef<HTMLElement>(null);
  return <article ref={root} className="report-evidence" aria-label={evidence.title}>
    <header className="report-evidence-cover">
      <h3>{evidence.title}</h3>
      <p>{evidence.scope}</p>
      {evidence.metrics.length > 0 && <dl>
        {evidence.metrics.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>}
    </header>
    <section aria-label="核心结论">
      <h3>核心结论</h3>
      <div className="report-evidence-findings">
        {evidence.findings.map(item => <div key={item.title}>
          <h4>{item.title}</h4><p>{item.text}</p>
        </div>)}
      </div>
    </section>
    <nav className="no-print" aria-label="报告目录" style={{display:"flex",flexWrap:"wrap",gap:8}}>
      {[...evidence.sections.map(s=>s.title),"数据来源与计算口径"].map((title,i)=>
        <button type="button" key={i} onClick={()=>root.current?.querySelectorAll(":scope > section")[i+1]?.scrollIntoView({block:"start"})}>{i+1}　{title}</button>)}
    </nav>
    {evidence.sections.map(section => <ReportEvidenceSectionView key={section.title} section={section} />)}
    <section>
      <h3>数据来源与计算口径</h3>
      <ol>{evidence.methods.map(line => <li key={line}>{line}</li>)}</ol>
    </section>
  </article>;
}
