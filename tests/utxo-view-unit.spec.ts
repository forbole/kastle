import { expect, test } from "@playwright/test";
import type { AccountUtxo } from "@/lib/utxo/rows";
import type { IUtxoEntry } from "@/wasm/core/kaspa";
import { loadUtxoModules, type UtxoModules } from "./utxo-modules";

let m: UtxoModules;
test.beforeAll(async () => {
  m = await loadUtxoModules("utxo-view");
});

const addressOf = (key: string) =>
  new m.PrivateKey(key).toPublicKey().toAddress("mainnet").toString();
const A = () => addressOf("11".repeat(32));
const B = () => addressOf("22".repeat(32));
const FOREIGN = () => addressOf("33".repeat(32));

const entry = (n: number, amount: bigint, address: string, extra = {}) =>
  ({
    address,
    outpoint: { transactionId: n.toString(16).padStart(64, "0"), index: n % 3 },
    amount,
    scriptPublicKey: m.payToAddressScript(address),
    blockDaaScore: 1_000n,
    isCoinbase: false,
    ...extra,
  }) as unknown as IUtxoEntry;

const row = (id: string, address: string, amount: bigint, extra = {}) =>
  ({
    id,
    address,
    amount,
    daa: 5n,
    status: "available",
    ...extra,
  }) as AccountUtxo;

test.describe("format", () => {
  test("KAS has 2 decimals at least and 8 at most", () => {
    expect(m.formatKasAmount(31.2)).toBe("31.20");
    expect(m.formatKasAmount(321154.2)).toBe("321,154.20");
    expect(m.formatKasAmount(0.00062)).toBe("0.00062");
    expect(m.formatKasAmount(0.00000001)).toBe("0.00000001");
    expect(m.kasLabel(1_248_239_000_000n)).toBe("12,482.39 KAS");
    expect(m.sompiToKas(2_870_000_012_345_678n)).toBe(28_700_000.12345678);
  });

  test("a label is exact where a number no longer is", () => {
    for (const [sompi, label] of [
      [10_000_000_000_000_002n, "100,000,000.00000002 KAS"],
      // the whole supply, less one sompi
      [2_870_399_999_999_999_999n, "28,703,999,999.99999999 KAS"],
      [0n, "0.00 KAS"],
      [1n, "0.00000001 KAS"],
      [10_000_000n, "0.10 KAS"],
      [100_000_000n, "1.00 KAS"],
      [120_000_000n, "1.20 KAS"],
      [123_000_000n, "1.23 KAS"],
      [123_400_000n, "1.234 KAS"],
      [100_000_010n, "1.0000001 KAS"],
      [99_999_999_999n, "999.99999999 KAS"],
      [100_000_000_000n, "1,000.00 KAS"],
    ] as const) {
      expect(m.kasLabel(sompi)).toBe(label);
    }
  });

  test("a UTXO's date and outpoint", () => {
    expect(m.utxoDateLabel(new Date(2026, 10, 30, 12).getTime())).toBe(
      "Nov 30",
    );
    expect(m.utxoDateLabel(undefined)).toBe("–");
    expect(m.shortOutpoint(`4f9a1c${"0".repeat(54)}d27e`, 0)).toBe(
      "4f9a1c…d27e:0",
    );
  });
});

test.describe("rows", () => {
  test("token state and another key's UTXOs are counted, never listed", () => {
    const { rows, unsupportedCount } = m.toAccountUtxos(
      [
        entry(1, 5n, A()),
        entry(2, 6n, B(), { isCoinbase: true, blockDaaScore: 99_500n }),
        entry(3, 7n, A(), { covenantId: "11".repeat(32) }),
        entry(4, 8n, FOREIGN()),
        entry(5, 9n, A(), { blockDaaScore: 99_999n }),
      ],
      {
        accountAddresses: [A(), B()],
        networkId: "mainnet",
        virtualDaaScore: 100_000n,
      },
    );
    expect(unsupportedCount).toBe(2);
    expect(rows.map((r) => [r.address, String(r.amount), r.status])).toEqual([
      [A(), "5", "available"],
      [B(), "6", "maturing"],
      [A(), "9", "pending"],
    ]);
  });

  test("small is below 1 KAS, available, and at the asked address", () => {
    const rows = [
      row("just below", A(), 99_999_999n),
      row("exactly 1 KAS", A(), 100_000_000n),
      row("other address", B(), 5n),
      row("pending", A(), 5n, { status: "pending" }),
      row("in use", A(), 5n, { status: "inUse" }),
    ];
    expect(m.smallAvailable(rows, A()).map((r) => r.id)).toEqual([
      "just below",
    ]);
  });

  const fmt = {
    formatKas: (kas: number) => m.formatKasAmount(kas),
    formatFiat: (kas: number) => `≈ $${(kas / 5).toFixed(2)}`,
    dateOf: () => undefined,
  };

  test("groups follow the account's address order, empty ones left out", () => {
    const { groups, totalUtxoCount, totalLabel } = m.toUtxoGroups(
      [
        row("b1", B(), 200_000_000n),
        row("a1", A(), 3_120_000_000n, { daa: 77n }),
        row("a2", A(), 50_000_000n, { status: "pending" }),
      ],
      fmt,
      [A(), FOREIGN(), B()],
    );
    expect(groups.map((g) => [g.utxoCount, g.totalLabel])).toEqual([
      [2, "31.70 KAS"],
      [1, "2.00 KAS"],
    ]);
    expect(groups[0].addressLabel).toMatch(/^kaspa:.{4}….{4}$/);
    expect(groups[0].utxos[0]).toEqual({
      id: "a1",
      amount: "31.20",
      amountValue: 31.2,
      fiat: "≈ $6.24",
      date: "–",
      dateValue: 77,
      status: undefined,
    });
    expect(groups[0].utxos[1].status).toBe("pending");
    expect([totalUtxoCount, totalLabel]).toEqual([3, "33.70 KAS"]);
  });

  test("the totals are exact where a number no longer is", () => {
    const { groups, totalLabel } = m.toUtxoGroups(
      [row("a", A(), 10_000_000_000_000_000n), row("b", A(), 2n)],
      fmt,
      [A()],
    );
    expect(groups[0].totalLabel).toBe("100,000,000.00000002 KAS");
    expect(totalLabel).toBe("100,000,000.00000002 KAS");
  });

  test("addresses that shorten to the same text get longer labels", () => {
    const like = (mid: string) => `kaspa:qr34${mid}xk45f`;
    const twins = [like("1".repeat(50)), like("2".repeat(50))];
    const { groups } = m.toUtxoGroups(
      [...twins, B()].map((address, i) => row(`r${i}`, address, 5n)),
      fmt,
      [...twins, B()],
    );
    const labels = groups.map((g) => g.addressLabel);
    expect(new Set(labels).size).toBe(3);
    expect(labels[0]).toBe("kaspa:qr34111111…11111xk45f");
    expect(labels[2]).toMatch(/^kaspa:.{4}….{4}$/);
  });

  test("an empty wallet has no groups", () => {
    expect(m.toUtxoGroups([], fmt, [A()])).toEqual({
      groups: [],
      totalUtxoCount: 0,
      totalLabel: "0.00 KAS",
    });
  });
});

test.describe("review", () => {
  const estimate = (inputCount: number, resultCount: number) => ({
    fee: 62_000n,
    amount: 1_248_239_000_000n,
    inputCount,
    resultCount,
    addressCount: 1,
    spansOtherAddresses: false,
    dropped: 0,
    maturityUnknown: false,
  });
  const context = {
    totalCount: 53,
    walletAddress: "kaspa:me",
    fiatOf: () => "$0.02" as string | undefined,
    currencyCode: "USD",
  };

  test("the counts of the design's four cases", () => {
    for (const [before, inputs, results, after] of [
      [53, 3, 1, 51],
      [53, 48, 1, 6],
      [53, 5, 1, 49],
      [205, 200, 3, 8],
    ]) {
      const summary = m.toCombineSummary(estimate(inputs, results), {
        ...context,
        totalCount: before,
      });
      expect(summary.utxoCountBefore).toBe(before);
      expect(summary.utxoCountAfter).toBe(after);
    }
  });

  test("the balance changes by the fee", () => {
    const summary = m.toCombineSummary(estimate(3, 1), context);
    expect(summary).toMatchObject({
      amountLabel: "12,482.39 KAS",
      feeLabel: "0.00062 KAS",
      changeLabel: "-0.00062 KAS",
      changeFiatLabel: "≈ -$0.02 USD",
      addressCount: 1,
      walletAddress: "kaspa:me",
    });
    expect(
      m.toCombineSummary(estimate(3, 1), {
        ...context,
        fiatOf: () => undefined,
      }).changeFiatLabel,
    ).toBe("≈ –");
  });

  const planOf = (count: number) => {
    const entries = Array.from({ length: count }, (_, i) =>
      entry(i + 1, 206_040_000n, A()),
    );
    return m.planCombine({
      entries,
      selected: entries.map((e) => m.outpointKey(e.outpoint)),
      accountAddresses: [A()],
      changeAddress: A(),
      networkId: "mainnet",
      virtualDaaScore: 1_000_000n,
    });
  };

  test("raw details: a line per input, a line per transaction, total fee and mass", async () => {
    const one = m.toRawDetails(await planOf(2), A());
    expect(one.inputs).toEqual([
      "000000…0001:1 · 2.0604 KAS",
      "000000…0002:2 · 2.0604 KAS",
    ]);
    expect(one.outputs).toHaveLength(1);
    expect(one.outputs[0]).toMatch(
      /^kaspa:.{4}….{4} \(this wallet\) · 4\.118058 KAS$/,
    );
    expect(one.feeLabel).toBe("0.002742 KAS");
    expect(one.mass).toMatch(/^\d,\d{3}$/);

    // two transactions of equal inputs: equal lines, both shown
    const two = m.toRawDetails(await planOf(160), A());
    expect(two.inputs).toHaveLength(160);
    expect(two.outputs).toHaveLength(2);
    expect(two.outputs[0]).toBe(two.outputs[1]);
    expect(two.feeLabel).toBe("0.179892 KAS");
  });

  test("the copied text is the unsigned transaction, or an array of them", async () => {
    const one = JSON.parse(m.rawTransactionsText(await planOf(2)));
    expect(one.inputs).toHaveLength(2);
    const several = JSON.parse(m.rawTransactionsText(await planOf(81)));
    expect(several.map((t: any) => t.inputs.length)).toEqual([41, 40]);
  });
});
