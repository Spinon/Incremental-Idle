/** The cloud store only speaks English. */
const PT: Record<string, string> = {
  'Login successful.': 'Login concluído.',
  'Recovery code sent. Check your email.': 'Código enviado. Confira seu e-mail.',
  'Code confirmed. Choose a new password.': 'Código confirmado. Escolha uma nova senha.',
  'Password updated. Sign in again.': 'Senha atualizada. Entre de novo.',
  'Signed out. Local progress remains on this device.': 'Você saiu. O progresso local continua neste aparelho.',
  'Account created.': 'Conta criada.',
  'Account created. Check your email to confirm before logging in.': 'Conta criada. Confirme pelo e-mail antes de entrar.',
  'Cloud save is up to date.': 'O save na nuvem está em dia.',
  'Cloud save updated.': 'Save na nuvem atualizado.',
  'A newer cloud save is available.': 'Há um save mais recente na nuvem.',
  'Restoring cloud save.': 'Restaurando o save da nuvem.',
  'Cloud and local progress differ. Choose which one to keep.': 'O progresso da nuvem e o local são diferentes. Escolha qual manter.',
  'Cloud progress changed during upload. Choose which one to keep.': 'O progresso da nuvem mudou durante o envio. Escolha qual manter.',
  'Local progress is newer than the cloud save. Choose which one to keep.': 'O progresso local é mais novo que o da nuvem. Escolha qual manter.',
}

export const cloudText = (message: string | null, en: boolean) => message && !en ? PT[message] ?? message : message
