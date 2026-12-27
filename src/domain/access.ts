export const USER_TYPES = ['admin', 'operations', 'supplier', 'brand'] as const;
export type UserType = (typeof USER_TYPES)[number];

/** "own": only orders of the user's own brand or factories. */
export type Reach = 'all' | 'own' | 'no';

/** The access table from requirement A2. Every action checks it, anything not listed is refused. */
export const ACCESS = {
  seeOrders: { admin: 'all', operations: 'all', supplier: 'own', brand: 'own' },
  editOrders: { admin: 'all', operations: 'all', supplier: 'no', brand: 'no' },
  cancelOrders: { admin: 'all', operations: 'no', supplier: 'no', brand: 'no' },
  sendUpdates: { admin: 'no', operations: 'no', supplier: 'own', brand: 'no' },
  verifyUpdates: { admin: 'all', operations: 'all', supplier: 'no', brand: 'no' },
  uploadReports: { admin: 'all', operations: 'all', supplier: 'no', brand: 'no' },
  importOrders: { admin: 'all', operations: 'all', supplier: 'no', brand: 'no' },
  exportOrders: { admin: 'all', operations: 'all', supplier: 'own', brand: 'own' },
  seeBrandReport: { admin: 'all', operations: 'all', supplier: 'no', brand: 'own' },
  seeInternalReport: { admin: 'all', operations: 'all', supplier: 'no', brand: 'no' },
  /** Suppliers and brands also need the file to be shared with them [R3]. */
  openReports: { admin: 'all', operations: 'all', supplier: 'own', brand: 'own' },
  manageCompanies: { admin: 'all', operations: 'no', supplier: 'no', brand: 'no' },
  manageUsers: { admin: 'all', operations: 'no', supplier: 'no', brand: 'no' },
  changeSetup: { admin: 'all', operations: 'no', supplier: 'no', brand: 'no' },
  seeHistory: { admin: 'all', operations: 'no', supplier: 'no', brand: 'no' },
} as const satisfies Record<string, Record<UserType, Reach>>;

export type Action = keyof typeof ACCESS;

export const reach = (userType: UserType, action: Action): Reach => ACCESS[action][userType];
export const may = (userType: UserType, action: Action) => reach(userType, action) !== 'no';
