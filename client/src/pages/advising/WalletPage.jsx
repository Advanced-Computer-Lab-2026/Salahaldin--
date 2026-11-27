import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Shell from "../../components/ui/Shell.jsx";
import PageHead from "../../components/ui/PageHead.jsx";
import { cleanMessage } from "../../utils/cleanMessage.js";
import SortTable from "../../components/s3/SortTable.jsx";
import DefsToolbar from "../../components/s3/DefsToolbar.jsx";
import { useSort } from "../../components/s3/sortHead.jsx";
import ListPager, { usePagedRows } from "../../components/ui/ListPager.jsx";
import WalletTabs, {
  useWaitingExtraHours,
} from "../../components/wallet/WalletTabs.jsx";
import { useAuth } from "../../state/AuthContext.jsx";
import { walletApi } from "../../services/walletApi.js";
import { academicTermsApi } from "../../services/academicTermsApi.js";
import { termName } from "../../utils/academicTerms.js";
import { pickAdvisingTerm } from "../../utils/preferences.js";
import { formatDate, formatTime } from "../../utils/formatDate.js";
import {
  EMPTY,
  TABS,
  egp,
  inTab,
  isCredit,
  matches,
  normalizeWallet,
  relatedText,
  signedAmount,
  sortEntries,
  total,
} from "../../utils/wallet.js";
import "./WalletPage.css";

const COLUMNS = [
  {
    key: "date",
    header: "Date",
    width: "160px",
    sortKey: "date",
    render: (entry) => (
      <>
        {formatDate(entry.date)}
        <span className="sub">{formatTime(entry.date)}</span>
      </>
    ),
  },
  {
    key: "type",
    header: "Type",
    width: "190px",
    sortKey: "type",
    render: (entry) => (
      <span className={`chip ${isCredit(entry) ? "green" : "red"}`}>
        {isCredit(entry) ? "Refund credit" : "Payment debit"}
      </span>
    ),
  },
  {
    key: "related",
    header: "Related request or payment",
    width: "minmax(240px, 1fr)",
    sortKey: "related",
    render: (entry) => (
      <>
        {relatedText(entry)}
        {entry.request && (
          <span className="sub">Extra-hours request #{entry.request}</span>
        )}
      </>
    ),
  },
  {
    key: "amount",
    header: "Amount",
    width: "170px",
    sortKey: "amount",
    render: (entry) => (
      <span className="wallet-money">{signedAmount(entry)}</span>
    ),
  },
  {
    key: "after",
    header: "Balance after",
    width: "170px",
    sortKey: "after",
    render: (entry) => (
      <span className="wallet-money">
        {entry.balanceAfter == null ? "—" : egp(entry.balanceAfter)}
      </span>
    ),
  },
];

const PICK = {
  date: (e) => Date.parse(e.date) || 0,
  type: (e) => (isCredit(e) ? 0 : 1),
  related: (e) => relatedText(e),
  amount: (e) => (isCredit(e) ? e.amount : -e.amount),
  after: (e) => e.balanceAfter ?? -Infinity,
};

function WalletCard({ holder, studentId, term, balance }) {
  return (
    <div
      className="wallet-card"
      role="group"
      aria-label={`Student wallet of ${holder}, balance ${balance}`}
    >
      <div className="wallet-card-top">
        <span className="wallet-card-brand">
          <i aria-hidden="true" />
          CAMPUS/OS
        </span>
        <span className="wallet-card-kind">STUDENT WALLET</span>
      </div>
      <div className="wallet-card-mid">
        <svg
          className="wallet-chip"
          viewBox="0 0 12 9"
          width="60"
          height="45"
          shapeRendering="crispEdges"
          aria-hidden="true"
        >
          <path className="wallet-chip-body" d="M0 0h12v9H0z" />
          <path
            className="wallet-chip-lines"
            d="M0 3h4v1H0zM8 3h4v1H8zM0 6h4v1H0zM8 6h4v1H8zM4 0h1v9H4zM7 0h1v9H7z"
          />
          <path className="wallet-chip-shine" d="M1 1h2v1H1z" />
        </svg>
        <div>
          <span className="wallet-card-label">Balance</span>
          <b className="wallet-card-balance">{balance}</b>
        </div>
      </div>
      <div className="wallet-card-bottom">
        <div className="wallet-card-holder">
          <span className="wallet-card-label">Holder</span>
          <b>{holder}</b>
        </div>
        <div>
          <span className="wallet-card-label">Student ID</span>
          <b>{studentId}</b>
        </div>
        <div>
          <span className="wallet-card-label">Term</span>
          <b>{term}</b>
        </div>
      </div>
    </div>
  );
}

export default function WalletPage() {
  const { user } = useAuth();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === "default");

  const [wallet, setWallet] = useState({
    status: "loading",
    data: null,
    error: "",
  });
  const [reloadKey, setReloadKey] = useState(0);
  const [term, setTerm] = useState(null);
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const { sort, onSort, sortRows } = useSort("date", "desc", [
    "date",
    "amount",
    "after",
  ]);
  const waiting = useWaitingExtraHours(0);

  useEffect(() => {
    const controller = new AbortController();
    setWallet({ status: "loading", data: null, error: "" });
    walletApi
      .mine({ signal: controller.signal })
      .then((data) =>
        setWallet({ status: "ready", data: normalizeWallet(data), error: "" }),
      )
      .catch((err) => {
        if (err.name !== "AbortError")
          setWallet({ status: "error", data: null, error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    academicTermsApi
      .list({ signal: controller.signal })
      .then((terms) => setTerm(pickAdvisingTerm(terms)))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const isReady = wallet.status === "ready";
  const entries = useMemo(
    () => (isReady ? wallet.data.transactions : []),
    [isReady, wallet.data],
  );
  const base = entries.filter((entry) => matches(entry, query));
  const shown =
    sort.sortBy === "date" || sort.sortBy === "amount"
      ? sortEntries(
          base.filter((e) => inTab(e, tab)),
          sort.sortBy,
          sort.sortDir,
        )
      : sortRows(
          base.filter((e) => inTab(e, tab)),
          PICK,
        );
  const { pageRows, pager } = usePagedRows(shown, {
    id: "wallet",
    resetKey: JSON.stringify([tab, query, sort]),
  });
  const latest = entries[0];
  const balance = isReady ? egp(wallet.data.balance) : "EGP –";
  const searching = query.trim() !== "";

  return (
    <Shell
      path={["ADVISING_STUDENT", "WALLET"]}
      backTo={openedDirectly ? "/advising/schedule" : undefined}
      help="Refunds of extra-hours payments land here, and you can pay for approved extra hours with them. It is not a bank card."
    >
      <PageHead
        title="Wallet & extra hours"
        subtitle="Refunds land in your wallet; you can pay approved extra hours with it"
        subInline
        tabs={<WalletTabs current="wallet" waiting={waiting} />}
      />

      {wallet.status === "error" && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load your wallet</b>
            <span>{cleanMessage(wallet.error)}</span>
            <div>
              <button
                type="button"
                className="btn sm"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <section className="win s3" aria-label="My wallet">
        <div className="wallet-top wal-sect">
          <WalletCard
            holder={user?.fullName || "–"}
            studentId={user?.studentId || "–"}
            term={term ? termName(term) : "–"}
            balance={balance}
          />
          <div className="col wal-side">
            {waiting > 0 && (
              <div className="why wal-due">
                <span>
                  <b>
                    {waiting} extra-hours{" "}
                    {waiting === 1 ? "request is" : "requests are"} waiting to
                    be paid
                  </b>
                </span>
                <Link className="btn sm" to="/advising/extra-hours">
                  Settle it →
                </Link>
              </div>
            )}
            <div className="col wal-last">
              <span className="k">Last activity</span>
              <span>
                {isReady
                  ? latest
                    ? `${formatDate(latest.date)} · ${egp(Math.abs(latest.amount ?? 0))} ${isCredit(latest) ? "refunded to your wallet" : "paid from your wallet"}`
                    : "Nothing yet"
                  : "–"}
              </span>
            </div>
          </div>
        </div>

        {entries.length > 0 && (
          <DefsToolbar
            search={{
              label: "Search wallet transactions",
              placeholder:
                "Payment reference (WAL-2026-000318) or request number",
              value: query,
              onChange: setQuery,
            }}
            views={{
              label: "Show",
              value: tab === "all" ? "" : tab,
              options: [
                { value: "", label: "All", count: base.length },
                {
                  value: "credits",
                  label: "Refunds",
                  count: base.filter(isCredit).length,
                },
                {
                  value: "debits",
                  label: "Payments",
                  count: base.filter((e) => !isCredit(e)).length,
                },
              ],
              onChange: (value) => setTab(value || "all"),
            }}
            onClearAll={() => setQuery("")}
          />
        )}
        {(wallet.status === "loading" || entries.length > 0) && (
          <div className="rescap" aria-live="polite">
            <b>
              {wallet.status === "loading"
                ? "Loading…"
                : `${shown.length} of ${entries.length} ${entries.length === 1 ? "transaction" : "transactions"}`}
            </b>
          </div>
        )}
        {wallet.status !== "error" && (
          <SortTable
            label="Wallet transactions"
            className="wallet-table"
            sort={sort}
            onSort={onSort}
            columns={COLUMNS}
            rows={pageRows}
            getRowKey={(entry) => entry.key}
            loading={wallet.status === "loading"}
            emptyFloppy
            emptyTitle={searching ? "No matches" : EMPTY[tab][0]}
            emptyMessage={
              searching
                ? "Try another payment reference or request number."
                : EMPTY[tab][1]
            }
          />
        )}
        {pager.total > 0 && (
          <div className="lp-foot">
            <ListPager pager={pager} />
          </div>
        )}
      </section>
    </Shell>
  );
}
