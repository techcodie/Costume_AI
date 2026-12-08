'use client';

/**
 * His Billing & Expenses views — home(), list(), expList(), products(),
 * bank() and reports() — drawn from what the server read. Every figure here
 * is the server's or summed from the rows it sent; none is typed.
 */
import { low, type Product } from '../../../lib/catalogue';
import {
  listRows, type BankLine, type Kpis, type LedgerRead, type ListRow, type Money, type PayStatus,
} from '../../../lib/ledger';
import { anyAbove, fd, inPeriod, money, moneyOf, type DocType, type Period } from '../../../lib/ledger-math';
import { Ico, b, type IconName } from './parts';

export type View = 'home' | 'sales' | 'purchases' | 'expenses' | 'products' | 'bank' | 'reports';
export type Filter = 'all' | PayStatus | 'unpaid';

/* ── Overview ─────────────────────────────────────────────────────────────── */

function Tile({ label, value, icon, cls, onGo, testid }: { label: string; value: string; icon: React.ReactNode; cls?: string | false; onGo: () => void; testid: string }): React.ReactElement {
  return (
    <div className={b('bx', 'kpi', cls)} role="button" tabIndex={0} onClick={onGo} onKeyDown={(e) => { if (e.key === 'Enter') onGo(); }} data-testid={testid}>
      <span className={b('dot')}>{icon}</span><small>{label}</small><b>{value}</b>
    </div>
  );
}

export function Home({ k, go, act }: { k: Kpis; go: (v: View, filter?: Filter) => void; act: (a: string) => void }): React.ReactElement {
  /* Two of his buttons share an action (Add Expense, Create Expense Entry; HSN Codes twice), so each is named by its own id. */
  const ac = (icon: IconName, label: string, a: string, id: string): React.ReactElement => (
    <button type="button" data-act={a} data-testid={`s7-bill-home-${id}`} onClick={() => act(a)}><Ico n={icon} /> {label}</button>
  );
  const sec = (icon: IconName, title: string, line: string, link: string, to: View, buttons: React.ReactNode, testid: string): React.ReactElement => (
    <div className={b('bx', 'sec')} data-testid={testid}>
      <div className={b('top')}>
        <span className={b('ic')}><Ico n={icon} /></span>
        <div><h3>{title}</h3><p>{line}</p></div>
        <a role="link" tabIndex={0} onClick={() => go(to)} onKeyDown={(e) => { if (e.key === 'Enter') go(to); }}>{link}</a>
      </div>
      <div className={b('act')}>{buttons}</div>
    </div>
  );
  return (
    <div data-testid="s7-bill-home">
      <div className={b('kp')}>
        <Tile label="Total Sales" value={moneyOf(k.totalSales)} icon={<Ico n="doc" />} onGo={() => go('sales')} testid="s7-bill-kpi-sales" />
        <Tile label="Total Purchases" value={moneyOf(k.totalPurchases)} icon={<Ico n="cart" />} onGo={() => go('purchases')} testid="s7-bill-kpi-purchases" />
        <Tile label="Receivables" value={moneyOf(k.receivables)} icon={<Ico n="bank" />} onGo={() => go('sales', 'unpaid')} testid="s7-bill-kpi-receivables" />
        <Tile label="Payables" value={moneyOf(k.payables)} icon={<Ico n="wallet" />} onGo={() => go('purchases', 'unpaid')} testid="s7-bill-kpi-payables" />
        <Tile label="Paid" value={moneyOf(k.paid)} icon="✓" cls="ok" onGo={() => go('sales', 'paid')} testid="s7-bill-kpi-paid" />
        <Tile label="Overdue Invoices" value={String(k.overdueInvoices)} icon="!" cls={k.overdueInvoices > 0 && 'red'} onGo={() => go('sales', 'overdue')} testid="s7-bill-kpi-overdue" />
      </div>
      <div className={b('kp', 'k4')}>
        <Tile label="Overdue Receivable" value={moneyOf(k.overdueReceivable)} icon="!" cls={anyAbove(k.overdueReceivable) && 'red'} onGo={() => go('sales', 'overdue')} testid="s7-bill-kpi-overdue-receivable" />
        <Tile label="Overdue Payable" value={moneyOf(k.overduePayable)} icon="!" cls={anyAbove(k.overduePayable) && 'red'} onGo={() => go('purchases', 'overdue')} testid="s7-bill-kpi-overdue-payable" />
        <Tile label="Total Expenses" value={moneyOf(k.totalExpenses)} icon={<Ico n="wallet" />} onGo={() => go('expenses')} testid="s7-bill-kpi-expenses" />
        <Tile label="Draft Invoices" value={String(k.draftInvoices)} icon={<Ico n="doc" />} onGo={() => go('sales', 'draft')} testid="s7-bill-kpi-drafts" />
      </div>
      <div className={b('g2')} style={{ marginBottom: 12 }}>
        {sec('doc', 'Sales', 'Create and manage all sales documents', 'View all sales →', 'sales',
          <>{ac('doc', 'Create Tax Invoice', 'new:invoice', 'new-invoice')}{ac('doc', 'Create Quotation', 'new:quote', 'new-quote')}{ac('doc', 'Create Credit Note', 'new:credit', 'new-credit')}{ac('hash', 'HSN Codes', 'hsn', 'hsn-sales')}</>, 's7-bill-sec-sales')}
        {sec('cart', 'Purchases', 'Create and manage all purchase documents', 'View all purchases →', 'purchases',
          <>{ac('doc', 'Create Purchase Invoice', 'new:purchase', 'new-purchase')}{ac('doc', 'Create Debit Note', 'new:debit', 'new-debit')}{ac('hash', 'HSN Codes', 'hsn', 'hsn-purchases')}</>, 's7-bill-sec-purchases')}
      </div>
      <div className={b('g2')}>
        {sec('wallet', 'Expenses', 'Track and manage business expenses', 'View all expenses →', 'expenses',
          <>{ac('plus', 'Add Expense', 'expadd', 'add-expense')}{ac('doc', 'Create Expense Entry', 'expadd', 'expense-entry')}{ac('tag', 'Expense Categories', 'cats', 'cats')}{ac('up', 'Upload Bill', 'bill', 'bill')}</>, 's7-bill-sec-expenses')}
        {sec('box', 'Product Management', 'Manage products, categories & inventory', 'Open →', 'products',
          <>{ac('plus', 'Add Product', 'addprod', 'add-product')}{ac('grid', 'Product Catalog', 'catalog', 'catalog')}{ac('tag', 'Categories', 'pcats', 'pcats')}{ac('box', 'Inventory / Stock', 'stock', 'stock')}</>, 's7-bill-sec-products')}
      </div>
    </div>
  );
}

/* ── Sales and Purchases ──────────────────────────────────────────────────── */

const FILTERS: Exclude<Filter, 'unpaid'>[] = ['all', 'draft', 'sent', 'partial', 'paid', 'overdue'];

export function DocList({ data, side, filter, setFilter, q, setQ, onNew, onOpen, ro }: {
  data: LedgerRead; side: 'sales' | 'purchases'; filter: Filter; setFilter: (f: Filter) => void; q: string; setQ: (q: string) => void;
  onNew: (t: DocType) => void; onOpen: (row: ListRow) => void; ro: boolean;
}): React.ReactElement {
  const needle = q.trim().toLowerCase();
  const rows = listRows(data, side).filter((x) => {
    if (filter === 'unpaid') return x.payStatus !== 'paid' && x.payStatus !== 'draft' && x.type !== 'quote';
    return filter === 'all' || x.payStatus === filter;
  }).filter((x) => needle === '' || `${x.number}${x.party}`.toLowerCase().includes(needle));
  const kinds: [DocType, string][] = side === 'sales' ? [['invoice', 'Tax Invoice'], ['quote', 'Quotation'], ['credit', 'Credit Note']] : [['purchase', 'Purchase Invoice'], ['debit', 'Debit Note']];
  return (
    <div data-testid={`s7-bill-list-${side}`}>
      <div className={b('bar')}>
        <div className={b('chips')}>
          {FILTERS.map((f) => (
            <button key={f} type="button" className={b('chip', (filter === f || (filter === 'unpaid' && f === 'all')) && 'on')} data-filter={f} onClick={() => setFilter(f)}>
              {f[0]?.toUpperCase()}{f.slice(1)}
            </button>
          ))}
        </div>
        <input className={b('search')} placeholder={`Search number or ${side === 'sales' ? 'customer' : 'supplier'}`} aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <span style={{ flex: 1 }} />
        {kinds.map(([t, n], i) => (
          <button key={t} type="button" className={b('btn', i > 0 && 'sec2')} disabled={ro} data-act={`new:${t}`} data-testid={`s7-bill-new-${t}`} onClick={() => onNew(t)}><Ico n="plus" /> {n}</button>
        ))}
      </div>
      <div className={b('bx')} style={{ padding: '10px 14px' }}>
        {rows.length === 0 ? <div className={b('empty')}>Nothing here yet. Create your first document with the buttons above.</div> : (
          <table className={b('tb')}>
            <tbody>
              <tr><th>Number</th><th>{side === 'sales' ? 'Customer' : 'Supplier'}</th><th>Type</th><th>Date</th><th>Due</th><th className={b('r')}>Amount</th><th className={b('r')}>Balance</th><th>Status</th></tr>
              {rows.map((x) => (
                <tr key={`${x.source}:${x.id}`} className={b('row')} data-doc={x.id} data-source={x.source} data-status={x.payStatus} tabIndex={0}
                  onClick={() => onOpen(x)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(x); }}>
                  <td className={b('mono')}><b>{x.number}</b></td>
                  <td>{x.party}</td>
                  <td>{x.typeName}</td>
                  <td className={b('mono')}>{fd(x.issuedOn)}</td>
                  <td className={b('mono')}>{fd(x.dueOn)}</td>
                  <td className={b('r')}><b>{money(x.grandMinor, x.currency)}</b></td>
                  <td className={b('r')}>{x.type === 'quote' ? '—' : money(x.balanceMinor, x.currency)}</td>
                  <td><span className={b('st', x.payStatus)}>{x.payStatus}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/* ── Expenses ─────────────────────────────────────────────────────────────── */

export function ExpenseList({ data, period, onAdd, onDelete, ro }: {
  data: LedgerRead; period: Period; onAdd: () => void; onDelete: (id: string) => Promise<void>; ro: boolean;
}): React.ReactElement {
  const rows = data.expenses.filter((e) => inPeriod(e.spentOn, period, data.today)).sort((a, x) => (a.spentOn < x.spentOn ? 1 : -1));
  const total: Money = {};
  const by = new Map<string, number>();
  for (const e of rows) {
    total[e.currency] = (total[e.currency] ?? 0) + e.amountMinor;
    if (e.currency === data.currency) by.set(e.category, (by.get(e.category) ?? 0) + e.amountMinor);
  }
  const home = total[data.currency] ?? 0;
  return (
    <div data-testid="s7-bill-expenses">
      <div className={b('bar')}>
        <b style={{ font: '600 14px var(--obl-fb)' }} data-testid="s7-bill-expenses-total">Expenses · {moneyOf(total)}</b>
        <span style={{ flex: 1 }} />
        <button type="button" className={b('btn')} disabled={ro} onClick={onAdd} data-testid="s7-bill-expenses-add"><Ico n="plus" /> Add Expense</button>
      </div>
      <div className={b('g2')} style={{ gridTemplateColumns: '1.5fr 1fr' }}>
        <div className={b('bx')} style={{ padding: '10px 14px' }}>
          {rows.length === 0 ? <div className={b('empty')}>No expenses in this period.</div> : (
            <table className={b('tb')}>
              <tbody>
                <tr><th>Date</th><th>Paid to</th><th>Category</th><th>Mode</th><th className={b('r')}>Amount</th><th /></tr>
                {rows.map((e) => (
                  <tr key={e.id} data-expense={e.id}>
                    <td className={b('mono')}>{fd(e.spentOn)}</td><td>{e.vendorName}</td><td>{e.category}</td><td className={b('mono')}>{e.paidBy}</td>
                    <td className={b('r')}><b>{money(e.amountMinor, e.currency)}</b></td>
                    <td className={b('r')}><button type="button" className={b('x')} title="Delete" aria-label={`Delete expense ${e.reference}`} disabled={ro} onClick={() => { void onDelete(e.id); }}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className={b('bx')}>
          <h4 style={{ margin: '0 0 10px', font: '600 13px var(--obl-fb)' }}>By category</h4>
          {by.size === 0 ? <div className={b('empty')}>—</div> : [...by.entries()].sort((a, x) => x[1] - a[1]).map(([cat, v]) => (
            <div key={cat} style={{ marginBottom: 10 }} data-category={cat}>
              <div className={b('rowl')} style={{ padding: '0 0 4px' }}><b>{cat}</b><span className={b('a')}>{money(v)}</span></div>
              <div className={b('hbar')}><i style={{ width: `${home === 0 ? 0 : Math.round((v / home) * 100)}%`, background: 'var(--obl-navy)' }} /></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Products (the catalogue, shared with Inventory) ──────────────────────── */

export function Products({ data, sub, setSub, onAdd, onStock, ro }: {
  data: LedgerRead; sub: 'catalog' | 'stock' | 'pcats'; setSub: (s: 'catalog' | 'stock' | 'pcats') => void;
  onAdd: () => void; onStock: (id: string, delta: number) => Promise<void>; ro: boolean;
}): React.ReactElement {
  const named = data.products.filter((p): p is Product & { name: string } => p.name !== null);
  const cats = new Map<string, number>();
  for (const p of named) { const k = p.category ?? 'Uncategorised'; cats.set(k, (cats.get(k) ?? 0) + 1); }
  const lowCount = named.filter(low).length;
  const rate = (p: Product): string => (p.rateMinor === null ? '—' : `${money(p.rateMinor, p.currency)}${p.unit === null ? '' : `/${p.unit}`}`);
  const nav = (
    <div className={b('sub')}>
      {([['catalog', 'Product Catalog'], ['stock', 'Inventory / Stock'], ['pcats', 'Categories']] as const).map(([k, label]) => (
        <button key={k} type="button" className={b(sub === k && 'on')} data-sub={k} data-testid={`s7-bill-products-${k}`} onClick={() => setSub(k)}>{label}</button>
      ))}
    </div>
  );
  const top = (
    <div className={b('bar')}>
      {nav}<span style={{ flex: 1 }} />
      {lowCount > 0 ? <span className={b('st', 'overdue')} data-testid="s7-bill-low">{lowCount} low on stock</span> : null}
      <button type="button" className={b('btn')} disabled={ro || data.sheetLocked} onClick={onAdd} data-testid="s7-bill-addprod"><Ico n="plus" /> Add Product</button>
    </div>
  );
  if (sub === 'pcats') {
    return (
      <div data-testid="s7-bill-products" data-sub="pcats">
        {top}
        {cats.size === 0 ? <div className={b('bx')}><div className={b('empty')}>No products yet. Add one here or on the Inventory sheet.</div></div> : (
          <div className={b('kp', 'k4')}>
            {[...cats.entries()].map(([k, n]) => <div key={k} className={b('bx', 'kpi')} data-category={k}><small>{k}</small><b>{n} items</b></div>)}
          </div>
        )}
      </div>
    );
  }
  return (
    <div data-testid="s7-bill-products" data-sub={sub}>
      {top}
      <div className={b('bx')} style={{ padding: '10px 14px' }}>
        {named.length === 0 ? <div className={b('empty')}>No products yet. Add one here or on the Inventory sheet.</div> : (
          <table className={b('tb')}>
            <tbody>
              <tr><th>Product</th><th>Category</th><th>HSN/SAC</th><th className={b('r')}>Rate</th><th className={b('r')}>Tax</th>
                {sub === 'stock' ? <><th className={b('r')}>In stock</th><th>Level</th><th /></> : null}</tr>
              {named.map((p) => (
                <tr key={p.id} data-product={p.id}>
                  <td><b>{p.name}</b></td><td>{p.category ?? '—'}</td><td className={b('mono')}>{p.hsn ?? '—'}</td>
                  <td className={b('r')}>{rate(p)}</td><td className={b('r')}>{p.gstRate === null ? '—' : `${p.gstRate}%`}</td>
                  {sub !== 'stock' ? null : p.quantity === null ? (
                    <><td className={b('r', 'mono')}>n/a</td><td /><td /></>
                  ) : (
                    <>
                      <td className={b('r')} data-testid={`s7-bill-stock-${p.id}`}><b>{p.quantity.toLocaleString('en-IN')}</b> {p.unit ?? ''}</td>
                      <td>{p.moq === null ? null : <span className={b('st', low(p) ? 'overdue' : 'paid')}>{low(p) ? 'Reorder' : 'Healthy'}</span>}</td>
                      <td className={b('r')}>
                        <button type="button" className={b('x')} aria-label={`Ten fewer ${p.name}`} disabled={ro || data.sheetLocked} onClick={() => { void onStock(p.id, -10); }}>−</button>{' '}
                        <button type="button" className={b('x')} aria-label={`Ten more ${p.name}`} disabled={ro || data.sheetLocked} onClick={() => { void onStock(p.id, 10); }}>+</button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {data.sheetLocked ? <p className={b('mono')} style={{ color: 'var(--obl-mut)', marginTop: 8 }}>The Inventory sheet is locked, so products and stock cannot change until it is unlocked.</p> : null}
    </div>
  );
}

/* ── Cash & Bank ──────────────────────────────────────────────────────────── */

export type BankTab = 'overview' | 'banks' | 'stmt' | 'recon';

export function BankView({ data, tab, setTab, onAddBank, onImport, onMatch, onIgnore, ro }: {
  data: LedgerRead; tab: BankTab; setTab: (t: BankTab) => void; onAddBank: () => void; onImport: () => void;
  onMatch: (line: BankLine) => Promise<void>; onIgnore: (line: BankLine) => Promise<void>; ro: boolean;
}): React.ReactElement {
  const L = data.bankLines;
  const moneyIn: Money = {};
  const moneyOut: Money = {};
  for (const l of L) {
    if (l.inMinor > 0) moneyIn[l.currency] = (moneyIn[l.currency] ?? 0) + l.inMinor;
    if (l.outMinor > 0) moneyOut[l.currency] = (moneyOut[l.currency] ?? 0) + l.outMinor;
  }
  const open = L.filter((l) => l.state === 'open');
  const done = L.length - open.length;
  const nav = (
    <div className={b('sub')}>
      {([['overview', 'Overview'], ['banks', 'Banks'], ['stmt', 'Bank Statements'], ['recon', 'Statement Reconciliation']] as const).map(([k, label]) => (
        <button key={k} type="button" className={b(tab === k && 'on')} data-bt={k} data-testid={`s7-bill-bank-${k}`} onClick={() => setTab(k)}>{label}</button>
      ))}
    </div>
  );
  if (tab === 'banks') {
    return (
      <div data-testid="s7-bill-bank" data-tab="banks">
        {nav}
        <div className={b('bar')}><b style={{ font: '600 14px var(--obl-fb)' }}>Bank accounts</b><span style={{ flex: 1 }} />
          <button type="button" className={b('btn')} disabled={ro} onClick={onAddBank} data-testid="s7-bill-addbank"><Ico n="plus" /> Add bank</button></div>
        {data.bankAccounts.length === 0 ? <div className={b('bx')}><div className={b('empty')}>No bank accounts yet. Add one to keep its details here.</div></div> : (
          <div className={b('kp', 'k4')}>
            {data.bankAccounts.map((a) => (
              <div key={a.id} className={b('bx', 'kpi')} data-bank={a.id}><span className={b('dot')}><Ico n="bank" /></span><small>{a.ifsc ?? '—'}</small>
                <b style={{ fontSize: 16 }}>{a.name}</b><small style={{ marginTop: 4 }}>{a.last4 === null ? '—' : `•••• ${a.last4}`}</small></div>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (tab === 'stmt') {
    return (
      <div data-testid="s7-bill-bank" data-tab="stmt">
        {nav}
        <div className={b('bar')}><b style={{ font: '600 14px var(--obl-fb)' }}>Statement lines</b><span style={{ flex: 1 }} />
          <button type="button" className={b('btn', 'sec2')} disabled={ro} onClick={onImport} data-testid="s7-bill-stmt-import"><Ico n="up" /> Import CSV</button></div>
        <div className={b('bx')} style={{ padding: '10px 14px' }}>
          {L.length === 0 ? <div className={b('empty')}>No statement lines yet. Import your bank’s CSV.</div> : (
            <table className={b('tb')}>
              <tbody>
                <tr><th>Date</th><th>Description</th><th className={b('r')}>Money in</th><th className={b('r')}>Money out</th><th>Status</th></tr>
                {L.map((l) => (
                  <tr key={l.id} data-line={l.id} data-state={l.state}>
                    <td className={b('mono')}>{fd(l.lineOn)}</td><td>{l.description}</td>
                    <td className={b('r')}>{l.inMinor > 0 ? money(l.inMinor, l.currency) : ''}</td>
                    <td className={b('r')}>{l.outMinor > 0 ? money(l.outMinor, l.currency) : ''}</td>
                    <td><span className={b('st', l.state === 'open' ? 'sent' : l.state === 'matched' ? 'paid' : 'draft')}>{l.state}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className={b('mono')} style={{ color: 'var(--obl-mut)', marginTop: 8 }}>CSV columns: date (YYYY-MM-DD), description, debit, credit.</p>
      </div>
    );
  }
  if (tab === 'recon') {
    return (
      <div data-testid="s7-bill-bank" data-tab="recon">
        {nav}
        <div className={b('bx')}>
          <h4 style={{ margin: '0 0 4px', font: '600 14px var(--obl-fb)' }}>Lines waiting for a match</h4>
          <p className={b('mono')} style={{ margin: '0 0 10px', color: 'var(--obl-mut)' }}>Match each to an invoice payment, or ignore it</p>
          {open.length === 0 ? <div className={b('empty')}>{L.length === 0 ? 'No statement lines yet. Import your bank’s CSV under Bank Statements.' : '✓ Every line has been matched or ignored.'}</div> : open.map((l) => (
            <div key={l.id} className={b('rowl')} style={{ background: '#fff', borderRadius: 12, padding: '10px 14px', marginBottom: 6 }} data-line={l.id}>
              <div>
                <b>{l.description}</b>
                <small>{fd(l.lineOn)} · {l.inMinor > 0 ? `in ${money(l.inMinor, l.currency)}` : `out ${money(l.outMinor, l.currency)}`}
                  {l.suggestion === null ? ' · no match found' : <> · suggested: <b>{l.suggestion.number}</b> {l.suggestion.partyName ?? ''}</>}</small>
              </div>
              <span className={b('a')}>
                {l.suggestion === null ? null : <><button type="button" className={b('btn')} disabled={ro} data-match={l.id} onClick={() => { void onMatch(l); }}>Match</button> </>}
                <button type="button" className={b('btn', 'sec2')} disabled={ro} data-ign={l.id} onClick={() => { void onIgnore(l); }}>Ignore</button>
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  const byCat = new Map<string, number>();
  for (const e of data.expenses) if (e.currency === data.currency) byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amountMinor);
  const catTotal = [...byCat.values()].reduce((a, x) => a + x, 0);
  return (
    <div data-testid="s7-bill-bank" data-tab="overview">
      {nav}
      <div className={b('kp', 'k4')}>
        <div className={b('bx', 'kpi', 'ok')}><span className={b('dot')}>↙</span><small>Money in</small><b data-testid="s7-bill-money-in">{moneyOf(moneyIn)}</b></div>
        <div className={b('bx', 'kpi', 'red')}><span className={b('dot')}>↗</span><small>Money out</small><b data-testid="s7-bill-money-out">{moneyOf(moneyOut)}</b></div>
        <div className={b('bx', 'kpi')}><span className={b('dot')}>⚑</span><small>Lines to match</small><b data-testid="s7-bill-to-match">{open.length}</b></div>
        <div className={b('bx', 'kpi')}><span className={b('dot')}>⇄</span><small>Reconciled · {done} of {L.length} lines</small><b>{L.length === 0 ? '—' : `${Math.round((done / L.length) * 100)}%`}</b></div>
      </div>
      <div className={b('g2')} style={{ marginBottom: 12 }}>
        <div className={b('bx')}>
          <h4 style={{ margin: '0 0 10px', font: '600 13px var(--obl-fb)' }}>Money out by category</h4>
          {byCat.size === 0 ? <div className={b('empty')}>No money out yet.</div> : [...byCat.entries()].map(([cat, v]) => (
            <div key={cat} style={{ marginBottom: 8 }}>
              <div className={b('rowl')} style={{ padding: '0 0 3px' }}><b>{cat}</b><span className={b('a')}>{money(v)}</span></div>
              <div className={b('hbar')}><i style={{ width: `${Math.round((v / catTotal) * 100)}%`, background: 'var(--obl-navy)' }} /></div>
            </div>
          ))}
        </div>
        <div className={b('bx')}>
          <h4 style={{ margin: '0 0 10px', font: '600 13px var(--obl-fb)' }}>Unmatched lines</h4>
          {open.length === 0 ? <div className={b('empty')}>{L.length === 0 ? 'No statement lines yet.' : '✓ Every line has been matched or ignored.'}</div> : (
            <div className={b('rowl')}><b>{open.length} line{open.length === 1 ? '' : 's'} need{open.length === 1 ? 's' : ''} attention</b>
              <span className={b('a')}><button type="button" className={b('btn')} data-bt="recon" onClick={() => setTab('recon')}>Reconcile now</button></span></div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Reports ──────────────────────────────────────────────────────────────── */

export function Reports({ data }: { data: LedgerRead }): React.ReactElement {
  const t = new Date(`${data.today}T00:00:00`);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(t.getFullYear(), t.getMonth() - (5 - i), 1);
    return { k: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, l: d.toLocaleDateString('en-IN', { month: 'short' }), s: 0, p: 0 };
  });
  const home = data.currency;
  const sign = (type: DocType): number => (type === 'credit' || type === 'debit' ? -1 : 1);
  let out = 0;
  let inn = 0;
  const top = new Map<string, number>();
  for (const d of data.documents) {
    if (d.status === 'draft' || d.type === 'quote' || d.currency !== home) continue;
    const m = months.find((x) => x.k === d.issuedOn.slice(0, 7));
    const g = d.totals.grandMinor * sign(d.type);
    if (m !== undefined) { if (d.side === 'sales') m.s += g; else m.p += g; }
    if (d.side === 'sales') out += d.totals.taxMinor * sign(d.type); else inn += d.totals.taxMinor * sign(d.type);
    if (d.type === 'invoice') { const n = d.partyName ?? '—'; top.set(n, (top.get(n) ?? 0) + d.totals.grandMinor); }
  }
  for (const e of data.earlier) {
    if (e.status === 'draft' || e.currency !== home) continue;
    const m = months.find((x) => x.k === e.issuedOn.slice(0, 7));
    if (m !== undefined) { if (e.side === 'sales') m.s += e.grandMinor; else m.p += e.grandMinor; }
    if (e.side === 'sales') top.set(e.partyName, (top.get(e.partyName) ?? 0) + e.grandMinor);
  }
  const mx = Math.max(1, ...months.map((m) => Math.max(m.s, m.p)));
  const h = (v: number): number => (Math.max(0, v) / mx) * 150;
  const tops = [...top.entries()].sort((a, x) => x[1] - a[1]);
  const first = tops[0]?.[1] ?? 1;
  return (
    <div data-testid="s7-bill-reports">
      <div className={b('g2')}>
        <div className={b('bx')}>
          <h4 style={{ margin: '0 0 4px', font: '600 14px var(--obl-fb)' }}>Sales vs purchases · last 6 months</h4>
          <p className={b('mono')} style={{ margin: '0 0 8px', color: 'var(--obl-mut)' }}><span style={{ color: '#14285f' }}>■</span> Sales &nbsp; <span style={{ color: '#b3123f' }}>■</span> Purchases</p>
          <svg viewBox="0 0 540 200" style={{ width: '100%' }} role="img" aria-label="Sales and purchases by month">
            {months.map((m, i) => {
              const x = 20 + i * 88;
              return (
                <g key={m.k} data-month={m.k}>
                  <rect x={x} y={170 - h(m.s)} width={30} height={h(m.s)} rx={5} fill="#14285f"><title>{`Sales ${m.l}: ${money(m.s)}`}</title></rect>
                  <rect x={x + 34} y={170 - h(m.p)} width={30} height={h(m.p)} rx={5} fill="#b3123f" opacity={0.85}><title>{`Purchases ${m.l}: ${money(m.p)}`}</title></rect>
                  <text x={x + 32} y={190} textAnchor="middle" fontSize={11} fontFamily="JetBrains Mono" fill="#6b6f7a">{m.l}</text>
                </g>
              );
            })}
          </svg>
        </div>
        <div className={b('bx')} data-testid="s7-bill-gst">
          <h4 style={{ margin: '0 0 10px', font: '600 14px var(--obl-fb)' }}>GST summary</h4>
          <div className={b('rowl')}><b>Output tax (sales)</b><span className={b('a')}>{money(out)}</span></div>
          <div className={b('rowl')}><b>Input tax credit (purchases)</b><span className={b('a')}>{money(inn)}</span></div>
          <div className={b('rowl')} style={{ borderTop: '1.5px solid #dfe2ec', marginTop: 6, paddingTop: 12 }}><b>Net GST payable</b><span className={b('a')} style={{ fontSize: 17, color: 'var(--obl-red)' }} data-testid="s7-bill-gst-net">{money(out - inn)}</span></div>
          <p className={b('mono')} style={{ color: 'var(--obl-mut)', margin: '10px 0 0' }}>
            From the documents in this workspace.{data.untaxedCount > 0 ? ` ${data.untaxedCount} bill${data.untaxedCount === 1 ? '' : 's'} recorded before this page carry no tax breakdown and are not in these figures.` : ''}
          </p>
        </div>
      </div>
      <div className={b('bx')} style={{ marginTop: 12 }}>
        <h4 style={{ margin: '0 0 10px', font: '600 14px var(--obl-fb)' }}>Top customers</h4>
        {tops.length === 0 ? <div className={b('empty')}>No invoices yet.</div> : tops.map(([n, v]) => (
          <div key={n} style={{ marginBottom: 10 }} data-customer={n}>
            <div className={b('rowl')} style={{ padding: '0 0 4px' }}><b>{n}</b><span className={b('a')}>{money(v)}</span></div>
            <div className={b('hbar')}><i style={{ width: `${Math.round((v / first) * 100)}%`, background: 'var(--obl-navy)' }} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

