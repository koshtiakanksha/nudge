"use client";

import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import { AvailablePeriod, BudgetComparison, CategorySpend, Insight, MerchantSpend, SpendingSummary, SpendingTrend } from "@/types/api";
import { Card, CardLabel } from "@/components/card";
import { PageHeader } from "@/components/page-header";
import { formatCurrency } from "@/lib/format";

const COLORS = ["#55715f", "#c4974f", "#b86f52", "#64748b", "#7c8f68", "#9f6a5f", "#445b65", "#8a7f62"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function AnalysisPage() {
  const [availablePeriods, setAvailablePeriods] = useState<AvailablePeriod[]>([]);
  const [selectedYear, setSelectedYear] = useState<number | "all">("all");
  const [selectedMonth, setSelectedMonth] = useState<number | "all">("all");

  const [summary, setSummary] = useState<SpendingSummary | null>(null);
  const [categories, setCategories] = useState<CategorySpend[]>([]);
  const [merchants, setMerchants] = useState<MerchantSpend[]>([]);
  const [trends, setTrends] = useState<SpendingTrend[]>([]);
  const [insights, setInsights] = useState<Insight[]>([]);
  const [comparison, setComparison] = useState<BudgetComparison | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const years = useMemo(() => Array.from(new Set(availablePeriods.map((p) => p.year))).sort((a, b) => b - a), [availablePeriods]);
  const monthsForYear = useMemo(
    () => (selectedYear === "all" ? [] : availablePeriods.filter((p) => p.year === selectedYear).map((p) => p.month).sort((a, b) => a - b)),
    [availablePeriods, selectedYear]
  );

  useEffect(() => {
    api.getAvailablePeriods().then(setAvailablePeriods).catch(() => {});
  }, []);

  useEffect(() => {
    const period = selectedYear === "all" ? undefined : { year: selectedYear, month: selectedMonth === "all" ? undefined : selectedMonth };
    setLoading(true);
    Promise.all([
      api.getSpendingSummary(period),
      api.getSpendingCategories(period),
      api.getSpendingMerchants(period),
      api.getSpendingTrends(period && { year: period.year }),
      api.getInsights(),
      api.getBudgetComparison(period && period.month !== undefined ? period : undefined),
    ])
      .then(([summaryRes, categoryRes, merchantRes, trendRes, insightRes, comparisonRes]) => {
        setSummary(summaryRes);
        setCategories(categoryRes);
        setMerchants(merchantRes);
        setTrends(trendRes);
        setInsights(insightRes);
        setComparison(comparisonRes);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load analysis"))
      .finally(() => setLoading(false));
  }, [selectedYear, selectedMonth]);

  const comparisonData = (comparison?.categories || []).filter((c) => c.allocated > 0 || c.actual > 0);

  return (
    <>
      <PageHeader title="Spending Analysis" subtitle="Patterns, trends, merchants, and AI-assisted insights from uploaded statements" />
      <div className="px-8 py-6 max-w-6xl space-y-6">
        <Card padded={false} className="px-4 py-3 flex items-center gap-3">
          <span className="text-xs text-slate uppercase tracking-wide">Period</span>
          <select
            value={selectedYear}
            onChange={(e) => { const v = e.target.value; setSelectedYear(v === "all" ? "all" : Number(v)); setSelectedMonth("all"); }}
            className="border border-line rounded-md px-2 py-1.5 text-sm"
          >
            <option value="all">All time</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          {selectedYear !== "all" && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value === "all" ? "all" : Number(e.target.value))}
              className="border border-line rounded-md px-2 py-1.5 text-sm"
            >
              <option value="all">Whole year</option>
              {monthsForYear.map((m) => <option key={m} value={m}>{MONTH_NAMES[m - 1]}</option>)}
            </select>
          )}
        </Card>

        {loading ? (
          <p className="text-sm text-slate">Analyzing spending...</p>
        ) : error ? (
          <Card><p className="text-sm text-clay">{error}</p></Card>
        ) : !summary || summary.transaction_count === 0 ? (
          <Card><p className="text-sm text-slate">No transactions found for this period.</p></Card>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Metric label="Income" value={formatCurrency(summary.total_income)} />
              <Metric label="Spending" value={formatCurrency(summary.total_spending)} />
              <Metric label="Net cash flow" value={formatCurrency(summary.net_cash_flow)} />
              <Metric label="Avg weekly spend" value={formatCurrency(summary.average_weekly_spending)} />
            </div>

            {summary.prediction_message ? (
              <Card className="bg-gold/5 border-gold/20"><p className="text-sm text-ink">{summary.prediction_message}</p></Card>
            ) : (
              <Card className="bg-moss/5 border-moss/20">
                <CardLabel>Upcoming month prediction</CardLabel>
                <p className="text-sm">Expected spending: <strong>{formatCurrency(summary.expected_next_month_spending || 0)}</strong> · Expected income: <strong>{formatCurrency(summary.expected_next_month_income || 0)}</strong> · Cash left: <strong>{formatCurrency(summary.cash_left_after_predicted_expenses || 0)}</strong></p>
              </Card>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card>
                <CardLabel>Category spending</CardLabel>
                {categories.length === 0 ? <p className="text-sm text-slate">No spending categories yet.</p> : (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={categories} dataKey="amount" nameKey="category" innerRadius={58} outerRadius={96}>
                          {categories.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                        </Pie>
                        <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card>
                <CardLabel>Monthly trend{selectedYear !== "all" ? ` (${selectedYear})` : ""}</CardLabel>
                {trends.length === 0 ? <p className="text-sm text-slate">Upload at least one statement to see trends.</p> : (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={trends}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis tickFormatter={(v) => `$${v}`} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                        <Legend />
                        <Line type="monotone" dataKey="spending" stroke="#b86f52" strokeWidth={2} />
                        <Line type="monotone" dataKey="income" stroke="#55715f" strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card>
                <CardLabel>Actual vs. budgeted{comparison ? ` (${comparison.month.slice(0, 7)})` : ""}</CardLabel>
                {!comparison?.has_budget ? (
                  <p className="text-sm text-slate">No budget saved for this month yet -- generate or save one on the Budget page to see this comparison. Pick a specific month above (not &ldquo;Whole year&rdquo;) to compare.</p>
                ) : comparisonData.length === 0 ? (
                  <p className="text-sm text-slate">No budgeted or actual spending to compare for this month.</p>
                ) : (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonData}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="category" tick={{ fontSize: 10 }} interval={0} angle={-20} height={70} />
                        <YAxis tickFormatter={(v) => `$${v}`} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                        <Legend />
                        <Bar dataKey="allocated" name="Budgeted" fill="#55715f" />
                        <Bar dataKey="actual" name="Actual" fill="#b86f52" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card>
                <CardLabel>Top merchants</CardLabel>
                {merchants.length === 0 ? <p className="text-sm text-slate">No merchant spending found.</p> : (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={merchants.slice(0, 8)}>
                        <XAxis dataKey="merchant_name" tick={{ fontSize: 10 }} interval={0} angle={-20} height={70} />
                        <YAxis tickFormatter={(v) => `$${v}`} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                        <Bar dataKey="amount" fill="#c4974f" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card>
                <CardLabel>AI insights</CardLabel>
                {insights.length === 0 ? <p className="text-sm text-slate">No insights yet. Upload more history for better recommendations.</p> : (
                  <div className="space-y-3">
                    {insights.map((insight, i) => (
                      <div key={i} className="border border-line rounded-md p-3">
                        <p className="text-sm font-medium">{insight.title}</p>
                        <p className="text-sm text-slate mt-1">{insight.detail}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-xs text-slate uppercase tracking-wide">{label}</p>
      <p className="text-2xl font-display font-semibold mt-1">{value}</p>
    </Card>
  );
}
