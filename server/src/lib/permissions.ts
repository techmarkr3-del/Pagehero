/**
 * Employee permission catalogue. Employees are deny-by-default: a key that is not
 * stored as enabled for that employee is treated as OFF. Customer Admins hold all of them.
 */
export const PERMISSIONS = {
  view_dashboard: 'View dashboard',
  view_pages: 'View assigned Pages',
  view_leads: 'View leads',
  view_inbox: 'View inbox',
  view_conversation_history: 'View conversation history',
  reply_conversations: 'Reply to conversations',
  send_individual: 'Send individual template messages',
  create_campaigns: 'Create campaigns',
  /** Kept so existing rows stay valid; there is no campaign editing, so the switch is not shown. */
  edit_campaigns: 'Edit campaigns (not used)',
  delete_draft_campaigns: 'Delete draft campaigns',
  run_campaigns: 'Run campaigns',
  schedule_campaigns: 'Schedule campaigns',
  cancel_campaigns: 'Pause / cancel campaigns',
  view_campaign_results: 'View campaign results',
  view_campaign_recipients: 'View campaign recipient list',
  export_campaign_results: 'Export campaign results',
  manage_templates: 'Create / edit templates',
  manage_labels: 'Manage labels',
  assign_leads: 'Assign leads',
  add_notes: 'Add notes',
  view_logs: 'View message logs',
  view_full_name: 'View full customer name',
  view_profile_picture: 'View customer profile picture',
  view_phone: 'View phone number',
  view_email: 'View email address',
  view_psid: 'View PSID',
  view_labels: 'View labels on leads',
  view_notes: 'View notes',
  view_page_identity: 'View Page name, photo and link',
  export_leads: 'Export leads',
  view_employee_activity: 'View other employees’ activity',
  connect_pages: 'Connect Facebook Pages',
  manage_employees: 'Manage employees',
  billing: 'Billing access',
  security_admin: 'Security administration',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

/** Never granted to employees, even if a row says so. */
export const ADMIN_ONLY: Permission[] = ['manage_employees', 'billing', 'security_admin'];

export const PRESETS: Record<string, Permission[]> = {
  none: [],
  agent: ['view_dashboard', 'view_pages', 'view_leads', 'view_inbox', 'view_conversation_history', 'reply_conversations',
    'add_notes', 'view_notes', 'view_labels', 'view_full_name', 'view_profile_picture', 'view_page_identity'],
  campaigner: ['view_dashboard', 'view_pages', 'view_leads', 'view_inbox', 'view_conversation_history', 'reply_conversations',
    'add_notes', 'view_notes', 'view_labels', 'view_full_name', 'view_profile_picture', 'view_page_identity',
    'create_campaigns', 'delete_draft_campaigns', 'run_campaigns', 'schedule_campaigns',
    'cancel_campaigns', 'view_campaign_results', 'view_campaign_recipients', 'view_logs', 'manage_labels', 'send_individual'],
};
