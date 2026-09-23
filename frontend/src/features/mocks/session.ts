export interface Session {
  userName: string;
  email: string;
  role: 'user' | 'admin';
  /** Keys in memory? Drives the lock-state indicator (DESIGN.md). */
  unlocked: boolean;
}

// Static mock. Later phases derive this from real auth state.
export const MOCK_SESSION: Session = {
  userName: 'A. Sharma',
  email: 'a.sharma@example.com',
  role: 'user',
  unlocked: true,
};
