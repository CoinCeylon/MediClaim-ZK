const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_PROVIDERS = [
  {
    id: "HOSPITAL_001",
    name: "City General Hospital",
    type: "Hospital",
    cardanoAddress:
      "addr_test1qra396ncduulez9jyv4g32xau6mvh4r5w66a69eq9y37r0rnnhnegjd47hqahw6hdpvtf5latv9u9hr54n6x9r4zvd2qxz863f",
  },
  {
    id: "CLINIC_002",
    name: "Family Health Clinic",
    type: "Clinic",
    cardanoAddress:
      "addr_test1qr0xsrnrzhfzhulpaslnxdna9xmyqv0x98t7m7uu5d0zhv47fq6xg0h9mv6met56shm2lf8zt80ye7x35lw4lg8sj9cs79qfwv",
  },
  {
    id: "PHARMACY_003",
    name: "MediCare Pharmacy",
    type: "Pharmacy",
    cardanoAddress:
      "addr_test1qzeumcx5qn64yc3j3vmgjk4jcg0p66jkcmyagwflcqj2dsu4e3xcww0wvz27w3k5203vmt8jxwsv08exrpnw0ek7k20qrkyn3r",
  },
  {
    id: "DENTIST_004",
    name: "Smile Dental Care",
    type: "Dental",
    cardanoAddress:
      "addr_test1qp03c6fpf6pcgvtd386q6drygka37pe62k8gmkdw6l9lyym0nvp5xcx2gg5k65p9w726j6a6x97qa6cl6wfpmakq6h8qz3c3kl",
  },
  {
    id: "EYE_CARE_005",
    name: "Vision Plus Center",
    type: "Vision",
    cardanoAddress:
      "addr_test1qrvwl398ajyct5dmt2afcwm7qpdmw0d9w5t8fe5sdkmhyfkyaa0fvq30spnjrfprll3h8nm5dq2j9yhtevtre2kv3m6qur74uy",
  },
];

const DEFAULT_POLICIES = [
  {
    id: "POL-SL-2048",
    patientId: "PATIENT_001",
    patientName: "John Doe",
    tier: "Platinum Cashless",
    coverageLimit: 500000,
    remainingCoverage: 500000,
    status: "ACTIVE",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "POL-SL-3091",
    patientId: "PATIENT_002",
    patientName: "Jane Smith",
    tier: "Standard Inpatient",
    coverageLimit: 350000,
    remainingCoverage: 350000,
    status: "ACTIVE",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "POL-SL-4105",
    patientId: "PATIENT_003",
    patientName: "Bob Johnson",
    tier: "Senior Care",
    coverageLimit: 250000,
    remainingCoverage: 250000,
    status: "ACTIVE",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

function buildDefaultConsents() {
  const consents = {};
  for (const patientId of ["PATIENT_001", "PATIENT_002", "PATIENT_003"]) {
    consents[patientId] = {};
    for (const provider of DEFAULT_PROVIDERS) {
      consents[patientId][provider.id] = true;
    }
  }
  return consents;
}

function createInitialState() {
  return {
    claimsByWallet: {},
    contracts: {},
    activeMidnightContract: null,
    cardanoEscrows: [],
    nullifiers: {},
    policies: DEFAULT_POLICIES.map((policy) => ({ ...policy })),
    consents: buildDefaultConsents(),
    auditLogs: [],
    challenges: {},
    sessions: {},
  };
}

function createPersistentStore(dataFilePath) {
  const resolvedPath = dataFilePath || path.join(__dirname, "data", "store.json");

  function load() {
    try {
      if (fs.existsSync(resolvedPath)) {
        const parsed = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
        return {
          ...createInitialState(),
          ...parsed,
        };
      }
    } catch (error) {
      console.warn("Failed to read persisted store, initializing fresh state:", error.message);
    }
    return createInitialState();
  }

  let state = load();

  function save() {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    fs.writeFileSync(resolvedPath, JSON.stringify(state, null, 2), "utf8");
  }

  // Persist initial seeded state so policies/consents exist immediately
  if (!fs.existsSync(resolvedPath)) {
    save();
  }

  return {
    getState: () => state,
    save,
    reset: () => {
      state = createInitialState();
      save();
      return state;
    },
  };
}

module.exports = {
  DEFAULT_PROVIDERS,
  DEFAULT_POLICIES,
  createPersistentStore,
};
