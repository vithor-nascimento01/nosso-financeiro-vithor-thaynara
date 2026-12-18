# Banco privado do Nosso Financeiro

Migração preparada e testada em projeto dedicado e inicialmente vazio do Supabase. O esquema é compatível com o estado local existente, mas não implementa sincronização no front-end.

- `finance_households`: grupo financeiro.
- `finance_members`: vínculo administrativo por UUID de Auth; apenas dois espaços, `v` e `t`. Não há autoinscrição.
- `finance_snapshots`: versões imutáveis, JSON validado na estrutura básica, chave composta e referência à versão anterior. Clientes autenticados podem apenas ler e acrescentar, se forem membros. Versões concorrentes conflitam; a aplicação deve preservar o estado local e solicitar resolução, nunca fazer sobrescrita silenciosa.
- Não expor chaves secretas, não persistir tokens em caches PWA e não sincronizar dados reais até o vínculo de identidade, consentimento para importação e teste de ponta a ponta.
- A primeira importação deverá partir de cópia local verificada, escolhida pelos titulares. Nenhuma importação automática. A aplicação continuará sem alterações na produção até a revisão.

Teste: `tests/finance_snapshot_rls.sql` usa identidades fictícias e reverte todos os dados de teste. Verifica isolamento, compartilhamento do casal, histórico imutável e bloqueio de terceiros. Não rodar em banco com usuários reais. Nenhuma chave, e-mail pessoal ou registro financeiro deve ser commitado.
