# Especificação de Segurança — SIGEA 2º BPMA

## 1. Invariantes de Dados e Controle de Acesso
1. **Nenhum usuário não homologado acessa dados operacionais**: Leituras e escritas em `/monthlyReports` exigem `status == 'approved'` no documento `/users/{uid}` (ou privilégio `isAdmin()`).
2. **Isolamento estrito de P3 por unidade**: Um usuário `p3` só pode ler, criar ou editar documentos de `/monthlyReports` onde `unitId == user.operationalUnitId` e `companyId` corresponda exatamente à companhia oficial daquela unidade.
3. **Escopo hierárquico de Comandantes**:
   - Comando `battalion` (2º BPMA Matriz - Chapecó) lê todas as 9 unidades.
   - Comando `cia_1` (1ª CIA - Chapecó) lê exclusivamente `companyId == 'cia_1'` (Chapecó, Concórdia, São Miguel do Oeste).
   - Comando `cia_2` (2ª CIA - Lages) lê exclusivamente `companyId == 'cia_2'` (Lages, Curitibanos, Joaçaba).
   - Comando `cia_3` (3ª CIA - Canoinhas) lê exclusivamente `companyId == 'cia_3'` (Canoinhas, Caçador, Porto União).
   - Comandantes não podem criar, editar ou excluir relatórios operacionais (apenas leitura).
4. **Proibição de auto-escalonamento de perfil**: Ao criar o próprio cadastro em `/users/{uid}`, o usuário é obrigado a gravar `role == 'pending'`, `status == 'pending'`, `operationalUnitId == 'none'` e `commandScopeId == 'none'`. Somente `isAdmin()` pode aprovar ou alterar `role`, `status`, `operationalUnitId` ou `commandScopeId`.
5. **Proteção contra Spoofing de Admin**: A verificação do e-mail do Administrador Master (`928954@pm.sc.gov.br`) exige obrigatoriamente `request.auth.token.email_verified == true`.
6. **Integridade dos 32 Indicadores**: O mapa `indicators` exige exatamente as 32 chaves `ind_01`..`ind_32` com valores numéricos `>= 0` e sem campos extras ocultos.

## 2. Payloads de Ataque ("Dirty Dozen")
1. **Self-Admin Escalation**: `POST /users/{uid}` com `{ role: "master_admin", status: "approved" }` por usuário comum -> `PERMISSION_DENIED`.
2. **Self-Approval Update**: `PATCH /users/{uid}` alterando `{ status: "approved" }` pelo próprio usuário -> `PERMISSION_DENIED`.
3. **Ghost Field Shadow Write**: `PATCH /monthlyReports/chapeco_2026_11` incluindo `{ approvedByCommand: true }` -> `PERMISSION_DENIED`.
4. **Cross-Unit P3 Tampering**: Usuário P3 de `lages` tentando gravar `/monthlyReports/chapeco_2026_11` -> `PERMISSION_DENIED`.
5. **Company-Unit Mismatch Spoof**: Usuário P3 de `chapeco` tentando gravar `unitId: "chapeco", companyId: "cia_2"` -> `PERMISSION_DENIED`.
6. **Commander Write Attempt**: Comandante `cia_1` tentando editar `/monthlyReports/chapeco_2026_11` -> `PERMISSION_DENIED`.
7. **Unverified Admin Email Spoof**: Token com `email: "928954@pm.sc.gov.br"` e `email_verified: false` tentando ler `/users` -> `PERMISSION_DENIED`.
8. **Blanket PII Listing**: Usuário P3 aprovado tentando listar `/users` -> `PERMISSION_DENIED`.
9. **Negative Indicator Poisoning**: Relatório mensal com `indicators.ind_01 = -5` -> `PERMISSION_DENIED`.
10. **Extra Indicator Key Injection**: Relatório com `indicators.ind_99 = 1` -> `PERMISSION_DENIED`.
11. **Oversized ID Poisoning**: Documento em `/monthlyReports/` com ID de 500 caracteres -> `PERMISSION_DENIED`.
12. **Audit Log Tampering**: Usuário tentando `UPDATE` ou `DELETE` em `/auditLogs/{logId}` -> `PERMISSION_DENIED`.
