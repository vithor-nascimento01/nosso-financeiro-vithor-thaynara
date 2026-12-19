# Banco privado do Nosso Financeiro

Migração preparada e testada em projeto dedicado e inicialmente vazio do Supabase. O esquema é compatível com o estado local existente, mas não implementa sincronização no front-end.

- `finance_households`: grupo financeiro.
- `finance_members`: vínculo administrativo por UUID de Auth; apenas dois espaços, `v` e `t`. Não há autoinscrição.
- `finance_snapshots`: versões imutáveis, JSON validado na estrutura básica, chave composta e referência à versão anterior. Clientes autenticados podem apenas ler e acrescentar, se forem membros. Versões concorrentes conflitam; a aplicação deve preservar o estado local e solicitar resolução, nunca fazer sobrescrita silenciosa.
- Não expor chaves secretas, não persistir tokens em caches PWA e não sincronizar dados reais até o vínculo de identidade, consentimento para importação e teste de ponta a ponta.
- A primeira importação deverá partir de cópia local verificada, escolhida pelos titulares. Nenhuma importação automática. A aplicação continuará sem alterações na produção até a revisão.

Teste: `tests/finance_snapshot_rls.sql` usa identidades fictícias e reverte todos os dados de teste. Verifica isolamento, compartilhamento do casal, histórico imutável e bloqueio de terceiros. Não rodar em banco com usuários reais. Nenhuma chave, e-mail pessoal ou registro financeiro deve ser commitado.

## Vínculo de identidade

A segunda migração cria uma lista de autorização em esquema privado, sem acesso da Data API. Uma trigger restrita vincula o membro ao UUID da conta no Auth somente depois de o e-mail da conta ser confirmado e coincidir com a autorização cadastrada pelo administrador. O vínculo é de uso único e não depende de metadados modificáveis pelo usuário. O teste `tests/finance_enrollment.sql` usa exclusivamente e-mails fictícios e faz rollback. Os endereços reais ficam somente no banco privado; nunca no Git.

Antes de uma publicação, configurar entrega de e-mails de Auth (SMTP do projeto, sujeito a restrições do provedor) e os redirecionamentos exatos do ambiente, testar login de ambos e impedir sincronização sem vínculo. O aplicativo não deve carregar dados remotos na sessão pública ou em localStorage. O lint informativo de RLS sem políticas no esquema privado é intencional: não há grants para os clientes e nenhum acesso por RLS.
