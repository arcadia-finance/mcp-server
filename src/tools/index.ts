import type { McpServer } from "@modelcontextprotocol/server";
import type { ArcadiaApiClient } from "../clients/api.js";
import type { ChainId, ChainConfig } from "../config/chains.js";
import { registerAccountTools } from "./read/account.js";
import { registerPoolTools } from "./read/pools.js";
import { registerAssetTools } from "./read/assets.js";
import { registerStrategyTools } from "./read/strategy.js";
import { registerPointsTools } from "./read/points.js";
import { registerGuideTools } from "./read/guides.js";
import { registerWalletTools } from "./read/wallet.js";
import { registerAssetManagerTools } from "./read/asset-managers.js";
import { registerAeroUpgradeReadTool } from "./read/aero-upgrade.js";
import { registerCreateTool } from "./write/account/create.js";
import { registerUpgradeTool } from "./write/account/upgrade.js";
import { registerDepositTool } from "./write/account/deposit.js";
import { registerWithdrawTool } from "./write/account/withdraw.js";
import { registerBorrowTool } from "./write/account/borrow.js";
import { registerRepayTool } from "./write/account/repay.js";
import { registerApproveTool } from "./write/wallet/approve.js";
import { registerPoolDepositTool } from "./write/pool/deposit.js";
import { registerPoolRedeemTool } from "./write/pool/redeem.js";
import { registerAutomationsTools } from "./write/asset-managers/automations.js";
import { registerAddLiquidityTool } from "./write/account/add-liquidity.js";
import { registerRemoveLiquidityTool } from "./write/account/remove-liquidity.js";
import { registerSwapTool } from "./write/account/swap.js";
import { registerDeleverageTool } from "./write/account/deleverage.js";
import { registerStakeTool } from "./write/account/stake.js";
import { registerCloseTool } from "./write/account/close.js";
import { registerAeroUpgradeTool } from "./write/account/aero-upgrade.js";
import { registerAdjustRangeTool } from "./write/account/adjust-range.js";
import { registerUpgradeVeloTool } from "./write/wallet/upgrade-velo.js";

export function registerAllTools(
  server: McpServer,
  api: ArcadiaApiClient,
  chains: Record<ChainId, ChainConfig>,
) {
  // Read tools
  registerAccountTools(server, api, chains);
  registerPoolTools(server, api);
  registerAssetTools(server, api);
  registerStrategyTools(server, api);
  registerPointsTools(server, api);
  registerGuideTools(server);
  registerWalletTools(server, chains, api);
  registerAssetManagerTools(server, api);
  registerAeroUpgradeReadTool(server, api);

  // Write tools — account
  registerCreateTool(server, chains);
  registerUpgradeTool(server, chains);
  registerDepositTool(server, chains);
  registerWithdrawTool(server, chains);
  registerBorrowTool(server, chains, api);
  registerRepayTool(server, chains);
  registerAddLiquidityTool(server, api, chains);
  registerRemoveLiquidityTool(server, api);
  registerSwapTool(server, api);
  registerDeleverageTool(server, api);
  registerStakeTool(server, api);
  registerCloseTool(server, api, chains);
  registerAeroUpgradeTool(server, api);
  registerAdjustRangeTool(server, api);

  // Write tools — wallet
  registerApproveTool(server, chains);
  registerUpgradeVeloTool(server, api);

  // Write tools — pool (lending tranches, ERC-4626)
  registerPoolDepositTool(server, chains);
  registerPoolRedeemTool(server, chains);

  // Write tools: asset managers (intent-based, compiled by the backend)
  registerAutomationsTools(server, api);
}
