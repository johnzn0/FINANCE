/** Traduz códigos estáveis do banco e erros do Supabase Auth para mensagens claras em português. */
const messages: Record<string, string> = {
  not_authenticated: 'Sua sessão expirou. Entre novamente.',
  already_in_family: 'Você já faz parte de um núcleo familiar.',
  not_family_member: 'Você não faz parte deste núcleo familiar.',
  not_family_admin: 'Só o administrador do núcleo pode fazer isso.',
  cannot_create_shared_wallet: 'Você não tem permissão para criar carteiras compartilhadas. Peça ao administrador.',
  wallet_name_taken: 'Você já tem uma carteira com esse nome. Escolha outro nome.',
  invalid_invite: 'Código inválido, expirado ou já usado. Peça um novo convite ao administrador.',
  no_wallet_access: 'Você não tem permissão para lançar nessa carteira.',
  invalid_amount: 'Informe um valor entre R$ 0,01 e R$ 9.999.999.999,99.',
  invalid_description: 'Descreva o lançamento (até 200 caracteres).',
  invalid_category: 'Essa categoria não serve para este tipo de lançamento. Escolha outra.',
  invalid_date: 'Data inválida.',
  invalid_kind: 'Tipo de lançamento inválido.',
  invalid_note: 'A observação pode ter no máximo 1.000 caracteres.',
  transaction_not_found: 'Este lançamento não existe mais ou você não tem acesso a ele.',
  transfer_not_editable: 'Transferências não podem ser editadas. Exclua e crie de novo.',
  same_wallet: 'Escolha carteiras diferentes para origem e destino.',
  voucher_transfer_not_allowed: 'O vale-alimentação não aceita transferências: ele é independente da conta.',
  investment_not_found: 'Este investimento não existe ou você não tem acesso a ele.',
  no_investment_access: 'Você não tem permissão para fazer isso neste investimento.',
  investment_archived: 'Este investimento está arquivado.',
  investment_name_taken: 'Você já tem um investimento com esse nome.',
  investment_not_shared: 'Participantes só existem em investimentos compartilhados.',
  cannot_create_shared_investment: 'Você não tem permissão para criar investimentos compartilhados. Peça ao administrador.',
  cannot_remove_last_manager: 'É preciso manter pelo menos uma pessoa gerenciando.',
  invalid_ticker: 'Código inválido. Use letras e números (ex.: PETR4).',
  invalid_name: 'Informe um nome de até 80 caracteres.',
  invalid_holder: 'O titular precisa ser integrante do núcleo.',
  invalid_investment: 'Alguns campos não se aplicam a esta categoria. Revise o cadastro.',
  invalid_quantity: 'Informe uma quantidade maior que zero.',
  invalid_tax: 'IR retido só vale para proventos.',
  invalid_valuation: 'Valor de mercado inválido para este tipo de investimento.',
  quantity_required: 'Informe a quantidade para este tipo de investimento.',
  quantity_not_allowed: 'Este investimento é controlado por valor: não informe quantidade.',
  insufficient_quantity: 'Você não tem essa quantidade na data informada. Confira compras e vendas.',
  movement_not_found: 'Este movimento não existe mais ou você não tem acesso a ele.',
  valuation_not_found: 'Esta avaliação não existe mais.',
  voucher_not_allowed_for_investments: 'O vale-alimentação não pode ser usado em investimentos.',
  linked_to_investment: 'Este lançamento pertence a um movimento de investimento. Altere o movimento.',
  // Categorias
  category_not_found: 'Esta categoria não existe ou você não tem acesso a ela.',
  no_category_access: 'Só quem criou esta categoria ou o administrador do núcleo pode alterá-la.',
  category_name_taken: 'Já existe uma categoria desse tipo com esse nome.',
  category_exists_archived: 'Já existe uma categoria arquivada com esse nome. Restaure-a em Conta → Categorias.',
  category_kind_locked: 'O tipo desta categoria não pode mais mudar. Crie outra com o tipo certo.',
  category_archived: 'Esta categoria está arquivada. Escolha outra ou restaure-a em Conta → Categorias.',
  category_in_system_use: 'O app usa esta categoria para os proventos dos investimentos. Ela não pode ser arquivada.',
  category_name_invalid: 'Dê um nome de até 40 caracteres à categoria.',
  category_kind_invalid: 'Escolha se a categoria é de despesa ou de receita.',
  category_icon_invalid: 'Escolha um dos ícones da lista.',
  category_color_invalid: 'Escolha uma das cores da lista.',
  // Cartões
  card_not_found: 'Este cartão não existe ou você não tem acesso a ele.',
  no_card_access: 'Você não tem permissão para fazer isso neste cartão.',
  card_archived: 'Este cartão está arquivado e não aceita compras novas.',
  card_name_taken: 'Você já tem um cartão com esse nome.',
  card_not_shared: 'Participantes só existem em cartões compartilhados.',
  cannot_create_shared_card: 'Você não tem permissão para criar cartões compartilhados. Peça ao administrador.',
  card_invalid_cycle: 'Dias de fechamento e vencimento inválidos. Eles precisam ser diferentes e, se vencem no mesmo mês, o fechamento deve ser até o dia 27.',
  invalid_label: 'O apelido pode ter no máximo 40 caracteres.',
  invalid_installments: 'Escolha de 1 a 60 parcelas (estorno é sempre de uma vez).',
  installment_too_small: 'O valor é pequeno demais para tantas parcelas: cada parcela precisa ter pelo menos R$ 0,01.',
  invalid_first_invoice_month: 'Escolha um mês de fatura próximo ao da compra.',
  card_invoice_locked: 'Esta compra tem parcela em fatura com pagamento. Para mudar valor, data ou parcelas, estorne o pagamento ou lance um estorno.',
  card_purchase_canceled: 'As parcelas restantes desta compra foram canceladas: valor, data e parcelas não mudam mais.',
  card_purchase_not_found: 'Esta compra não existe mais ou você não tem acesso a ela.',
  nothing_to_cancel: 'Não há parcelas para cancelar: as que restam estão em faturas com pagamento.',
  card_invoice_overpaid: 'Isso deixaria uma fatura com pagamento maior que o total. Lance o estorno em outra fatura ou estorne o pagamento.',
  card_invoice_not_found: 'Esta fatura não existe ou você não tem acesso a ela.',
  card_invoice_not_payable: 'Esta fatura não tem valor a pagar.',
  payment_exceeds_invoice: 'O valor é maior do que o que falta pagar nesta fatura.',
  card_payment_not_found: 'Este pagamento não existe mais ou você não tem acesso a ele.',
  voucher_not_allowed_for_card_payment: 'O vale-alimentação não pode pagar fatura de cartão.',
  linked_to_card_payment: 'Este lançamento é um pagamento de fatura. Para desfazer, estorne o pagamento na fatura do cartão.',
  // Avisos
  notification_preferences_invalid: 'Não foi possível salvar essa escolha. Recarregue a página e tente de novo.',
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'Email not confirmed': 'Confirme seu e-mail antes de entrar. Procure a mensagem na sua caixa de entrada.',
  'User already registered': 'Este e-mail já tem cadastro. Entre ou use outro e-mail.',
  // Recuperação de senha (códigos estáveis do Supabase Auth, vindos em `error.code`)
  same_password: 'A nova senha precisa ser diferente da senha atual.',
  weak_password: 'Essa senha é fraca ou fácil de adivinhar. Escolha outra, mais longa e variada.',
  over_email_send_rate_limit: 'Muitos e-mails enviados em pouco tempo. Aguarde alguns minutos e peça o link de novo.',
  over_request_rate_limit: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  session_not_found: 'O link de redefinição expirou. Peça um novo.',
  'Auth session missing': 'O link de redefinição expirou. Peça um novo.',
  'For security purposes, you can only request this after': 'Por segurança, aguarde alguns segundos antes de pedir outro link.',
}

function codeOf(error: unknown): string {
  if (typeof error === 'object' && error && 'code' in error) {
    const code = (error as { code: unknown }).code
    if (typeof code === 'string') return code
  }
  return ''
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error && 'message' in error) return String((error as { message: unknown }).message)
  return ''
}

export function friendlyError(error: unknown): string {
  const code = codeOf(error)
  if (code && code in messages) return messages[code]!
  const raw = messageOf(error)
  for (const [code, text] of Object.entries(messages)) {
    if (raw.includes(code)) return text
  }
  if (/rate limit|too many/i.test(raw)) return 'Muitas tentativas. Aguarde um pouco e tente de novo.'
  if (/failed to fetch|network/i.test(raw)) return 'Sem conexão com o servidor. Verifique sua internet e tente de novo.'
  return 'Algo deu errado. Tente de novo em instantes.'
}
