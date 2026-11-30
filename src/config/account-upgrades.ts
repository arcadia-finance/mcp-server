// Factory upgrade routes per version root: current version => target version and Merkle proofs.
export type UpgradeRoute = {
  version: number;
  proofs: readonly `0x${string}`[];
};

const LEGACY_VERSION_ROOT = "0x03a8115b458ca7ccb57dc8120b852092dd652c46642e100d332bdf624cd1eaf1";
const V5_VERSION_ROOT = "0x7dd5b4673a37a2d8f9f3e7913339e73cc4c7e66fc05928c2f920b3b80aec6c73";

const UPGRADE_ROUTES_BY_ROOT: Record<string, Record<number, UpgradeRoute>> = {
  [LEGACY_VERSION_ROOT]: {
    1: {
      version: 3,
      proofs: ["0x91da3fd0782e51c6b3986e9e672fd566868e71f3dbc2d6c2cd6fbb3e361af2a7"],
    },
    2: {
      version: 4,
      proofs: ["0xa15bc60c955c405d20d9149c709e2460f1c2d9a497496a7f46004d1772c3054c"],
    },
  },
  [V5_VERSION_ROOT]: {
    1: {
      version: 5,
      proofs: [
        "0x91da3fd0782e51c6b3986e9e672fd566868e71f3dbc2d6c2cd6fbb3e361af2a7",
        "0xa9bc9a3a348c357ba16b37005d7e6b3236198c0e939f4af8c5f19b8deeb8ebc0",
      ],
    },
    2: {
      version: 4,
      proofs: [
        "0x1471eb6eb2c5e789fc3de43f8ce62938c7d1836ec861730447e2ada8fd81017b",
        "0xa9bc9a3a348c357ba16b37005d7e6b3236198c0e939f4af8c5f19b8deeb8ebc0",
      ],
    },
    3: {
      version: 5,
      proofs: ["0xc8f5f83e4980b2f7866782c2384a4856c62a46363a498db0b7514bc56763a6e9"],
    },
  },
};

export function upgradeRouteFor(
  versionRoot: string,
  currentVersion: number,
): UpgradeRoute | undefined {
  return UPGRADE_ROUTES_BY_ROOT[versionRoot.toLowerCase()]?.[currentVersion];
}
