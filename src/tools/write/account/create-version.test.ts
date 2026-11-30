import { describe, it, expect, vi, beforeEach } from "vitest";
import { decodeFunctionData } from "viem";
import { factoryAbi } from "../../../abis/index.js";
import {
  createMockServer,
  createMockChains,
  parseToolResponse,
  TEST_ADDRESS,
  TEST_POOL,
} from "../../../test-utils.js";
import { registerCreateTool } from "./create.js";

const chain = vi.hoisted(() => ({ latestAccountVersion: 4n as bigint | Error }));

vi.mock("../../../clients/chain.js", () => ({
  getPublicClient: vi.fn(() => ({
    readContract: vi.fn(async ({ functionName }: { functionName: string }) => {
      if (functionName !== "latestAccountVersion") throw new Error("not mocked");
      if (chain.latestAccountVersion instanceof Error) throw chain.latestAccountVersion;
      return chain.latestAccountVersion;
    }),
  })),
}));

async function createdVersion(args: Record<string, unknown>) {
  const mock = createMockServer();
  registerCreateTool(mock.server, createMockChains());
  // Parse through the tool's input schema, as the MCP server does, so defaults apply.
  const { inputSchema } = vi.mocked(mock.server.registerTool).mock.calls[0][1] as unknown as {
    inputSchema: { parse: (input: unknown) => Record<string, unknown> };
  };
  const params = inputSchema.parse({
    salt: 1,
    wallet_address: TEST_ADDRESS,
    chain_id: 8453,
    ...args,
  });
  const result = await mock.getHandler("write_account_create")(params);
  const { transaction } = parseToolResponse(result);
  return decodeFunctionData({ abi: factoryAbi, data: transaction.data }).args[1];
}

describe("write_account_create account version", () => {
  beforeEach(() => {
    chain.latestAccountVersion = 4n;
  });

  it("creates a V4 spot account by default, also once V5 is registered", async () => {
    chain.latestAccountVersion = 5n;
    expect(await createdVersion({})).toBe(4n);
  });

  it("creates a margin account when a creditor is given without a version", async () => {
    expect(await createdVersion({ creditor: TEST_POOL })).toBe(3n);
    chain.latestAccountVersion = 5n;
    expect(await createdVersion({ creditor: TEST_POOL })).toBe(5n);
  });

  it("creates a margin request as V5 once the Factory has registered V5", async () => {
    chain.latestAccountVersion = 5n;
    expect(await createdVersion({ account_version: 3, creditor: TEST_POOL })).toBe(5n);
    expect(await createdVersion({ account_version: 5, creditor: TEST_POOL })).toBe(5n);
  });

  it("creates a margin request as V3 while V5 is not registered", async () => {
    expect(await createdVersion({ account_version: 3, creditor: TEST_POOL })).toBe(3n);
    expect(await createdVersion({ account_version: 5, creditor: TEST_POOL })).toBe(3n);
  });

  it("keeps the requested version when the Factory cannot be read", async () => {
    chain.latestAccountVersion = new Error("rpc down");
    expect(await createdVersion({ account_version: 3, creditor: TEST_POOL })).toBe(3n);
  });
});
