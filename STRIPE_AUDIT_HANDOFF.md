# STRIPE_AUDIT_HANDOFF.md
# COMIU Stripe���ϊ�� ? Claude�J�������ECodex�Ɨ�����҂�

��������: 2026-12-16 (JST)
�X�e�[�^�X: **Claude���Ȍ��؍ς� / Codex�Ɨ�����҂�**

---

## 1. �J���

| ���� | �l |
|------|-----|
| ���K���|�W�g�� | C:\saas (tokyo-ag/saas) |
| Stripe��p�J���� | C:\saas-stripe-dev |
| �u�����` | fix/stripe-webhook-integrity |
| �{�Ԋ�R�~�b�g | a12adf85e5751929d613268fe391ccdef4138d91 |
| �ŏI�J���R�~�b�g | **64d8b654873d758aed79fb6e80f4b525710da330** (COMIUPAY mock�C���E389/389) |

---

## 2. �t�F�[�Y�ʃR�~�b�g�ꗗ

| �t�F�[�Y | �R�~�b�gSHA | �T�v |
|---------|------------|------|
| 3-A | 7c53a9c8 | Webhook�p���� + Checkout Session�ƍ����� |
| 3-A.2 (1) | 811dc23b | ���q�IWebhook�I�[�i�[�V�b�v�g�[�N�� + ���[�X�@�\ |
| 3-A.2 (2) | ba08639d | 3A-01?3A-14: Webhook�ƍ��E�l���E�ʒm�����E���s���� |
| 3-A.3 (LEASE-01) | a354e1be | LEASE-01: �Ɩ��X�V��FOR UPDATE�g�����U�N�V������ŕی� |
| 3-A.3.1 (SUB-CANCEL-01) | 6225e4d7 | Transactional Outbox: ���T�u�X�N���v�V�������W���u |
| 3-A.3.2 (SUB-CANCEL-13?21) | e3a2e476 | ���ΏۍČ��؁E404�딻��C���Elivemode���؁E�Ǘ��ҕ��� |
| 3-A.3.3 (BUILD-01��) | 41b78924 | BUILD-01�C�� + SUB-CANCEL�r���h���S�� |
| 3-A.4 | bcd8614f | null�ƍ��o�C�p�X����: verifyCheckoutSession |
| 3-A.5 | 88fe0109 | �č��L�^�i����: try/catch���� + livemode�ǉ� |
| 3-A.6 | ed809177 | LINE�ʒm�����h�~: paymentNotifyRetryAt��TX��ŃZ�b�g |
| 3-A.7 | 0baad460 | �}�C�O���[�V�������S��: �d���r���K�[�h |
| 3-A.8 | 29d19407 | �S�̉�A + �����p������ |
| 3-A.3.4 (���{�C��) | 2150b833 | SUB-CANCEL���{�C��: cancelling�X�e�[�g + ���ʏ�ԊǗ� |
| 3-A.3.5 (���{�ďC��) | d97b16d5 | SUB-CANCEL-17/18: Stripe retrieve�� + DB�g���K�[ |
| 3-A.3.5 extended | a2b8ce26 | releaseSubLock EXISTS���L���m�F + INSERT�g���K�[�g�� |
| 3-A.3.5 �ǉ���� | c3d6d679 | trigger v2: same-sub reactivation block + initial lock fix |
| ASCII migration fix | d5f252b6 | �S�}�C�O���[�V�����t�@�C����ASCII�� |
| 3-A.6 (X-Line-Retry-Key) | c7523049 | X-Line-Retry-Key�i�����E�ė��p�E���s���M�h�~ |
| 3-B/3-C (��b) | f1d5694e | cancelled�\�񌈍ό��o + ���s�ԋ�TOCTOU�C�� |
| 3-B?3-F�č����� | 3c7e5e8c | �č������L�^�ESTRIPE_AUDIT_HANDOFF.md�X�V |
| 3-C REFUND-RETRY-01 | b261bc56 | �ڑ��^�C���A�E�g����pending���R�[�h�ی� |
| P2 fixes (F-03/F-04/REFUND) | 0edb534c | cursor pagination + feeRefundFailed + refund recovery |
| Phase 3-B/3-E/A6-04/REFUND-03/04 | b0c08c6f | payment_confirming + E-03 advisory lock + LINE retry age + refund reconcile |
| fix: SchedulerModule DI | 77dbf403 | StripeModule import added to SchedulerModule ? NestJS�N���C�� |
| P1/P2���� (stripe-webhook/scheduler) | 8b77db50 | SessionIdPendingError + LINE RetryKey pass-through |
| P1/P2�e�X�g�C�� | 0f91324c | �S8�e�X�g�C��: null session ID �� matching session ID, subscription.controller mock�ǉ� |
| **P1/P2�����R�~�b�g** | **aece4bb45114658af18712d33a1b95f393d8559f** | stripe-webhook.controller: SessionIdPendingError���� / scheduler: retryKey�n�� |
| **COMIUPAY�e�X�g�C��** | **64d8b654** | mock�s��12�����: assertPro mock + listAllConnectCharges flat array |

---

## 2b. �ǉ��m�F���� (a7717993 �ȍ~)

### Item 1: ���m���s���� 11��13 �̍���

| ���� | �� |
|------|------|
| base commit (a12adf85) �ł̂����spec | ���݂��Ȃ� (commit 2fbe4b4e, 0bad9afe �Œǉ�) |
| �ǉ����_�ł̎��s�� | comiu-pay: 12���Asubscription.controller: 1�� = �v13�� |
| ���u11��mock�s���v�Ƃ̊֌W | Phase 3-A.3.3 �񍐂�11����Stripe webhook mock�s���B�����13���͕ʂ�spec |
| �V�K��A | �Ȃ� (stash��r�Ŋm�F�ς�) |

### Item 2: E-03 ��PostgreSQL���� (9/9 PASS)

| �e�X�g | ���� |
|--------|------|
| T1: active sub �� checkout blocked | PASS |
| T2: plan-A active, plan-B not blocked | PASS |
| T3: concurrent advisory lock ? only one succeeds | PASS |
| T4: past_due sub �� checkout blocked | PASS |
| T5: unique index blocks duplicate active insert | PASS |

### Item 3: 3B-02 ��PostgreSQL���� (4/4 PASS, T5 enum�m�F�ő��)

| �e�X�g | ���� |
|--------|------|
| T1: payment_confirming enum exists | PASS |
| T2: cancel_check_retry_at/count columns exist | PASS |
| T3: payment_confirming occupies slot (not in cancel group) | PASS |
| T4: retry schedule [5,15,30,60]min, max 4 �� admin check | PASS |

### Item 4: SUB-CANCEL-17/18 ���T�[�r�X�������� (LEASE-01 16���Ƃ͕�)

**SUB-CANCEL-17: cancelling state gate blocks stale Worker A**

| �e�X�g | ���� |
|--------|------|
| setup: Worker A claims (pre-expired lease) | PASS |
| T1: Worker B claims after lease expiry | PASS |
| T2: Stale Worker A CANNOT transition to cancelling ? 0 rows ? BLOCKED | **PASS** |
| T3: Worker B CAN transition to cancelling | PASS |
| T4: Stale Worker A CANNOT mark done ? 0 rows | PASS |
| T5: Worker B marks done | PASS |

**SUB-CANCEL-18: enforce_cancel_lock trigger (BEFORE INSERT OR UPDATE)**

| �e�X�g | ���� |
|--------|------|
| T0: INSERT active WITHOUT lock -> allowed | PASS |
| T1: Initial lock acquisition (NULL->jobId) -> allowed | PASS |
| T2: Trigger blocked active UPDATE with lock held - P0001 | **PASS** |
| T3: INSERT active+lock blocked - P0001 | **PASS** |
| T4: Lock release + different subId + active -> allowed | PASS |

**E-03 multi-plan����e�i���g���� (4/4 PASS)**

| �e�X�g | ���� |
|--------|------|
| Q1: Same plan active -> checkout blocked (findFirst detects existing) | PASS |
| Q2: Different plan-B within same tenant -> allowed (spec: per-plan level) | PASS |
| Q3: plan-A advisory lock does NOT block plan-B advisory lock | PASS |
| Q4: Incomplete prior checkout detected -> blocks new checkout | PASS |

LEASE-01 concurrent���� (16/16 PASS, stale_business_updates=0) ���A�Ȃ��m�F�ς�

### Item 5: Build / �N��

| ���� | ���� |
|------|------|
| Backend npm run build | **PASS** |
| Frontend next build | **PASS** (compiled successfully in 7.3s) |
| NestJS �N�� | **PASS** (Nest application successfully started) |
| �N���G���[�C�� | 77dbf403: SchedulerModule �� StripeModule import �ǉ� |

### Stripe Sandbox

**BLOCKED**: STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET / STRIPE_CONNECT_CLIENT_ID / STRIPE_PLATFORM_SECRET_KEY ���������ݒ�

---

## 3. �S��Q���ޕ\

### Phase 3-A: Webhook�p�����ECheckout�ƍ�

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| TC-012 | Session ID�s��v | FIXED | 7c53a9c8 | session_id_mismatch�ԋp�Edispute�L�^ |
| TC-013 | ��z�E�ʉ݁E�e�i���g�s��v | FIXED | 7c53a9c8 | amount/currency/tenant�ƍ� |
| TC-016 | ����Event ID�̏d�� | FIXED | 811dc23b | FOR UPDATE + owner_token |
| TC-017 | �قȂ�Event ID�ɂ�铯�ꌈ�� | FIXED | ba08639d | stripePaymentIntentId�ɂ��ƍ� |
| TC-019 | �������� | FIXED | 7c53a9c8 | constructEvent��O��400 |
| TC-022 | Webhook��������DB��Q | FIXED | 811dc23b | 500�ԋp��Stripe�đ����p������ |

### Phase 3-A.3: �r������ESUB-CANCEL

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| LEASE-01 | �����L�҂��Ɩ��f�[�^��X�V�ł��� | FIXED | a354e1be | FOR UPDATE + ownerToken���� |
| SUB-CANCEL-01 | �����postTxFn�ŏ��� | FIXED | 6225e4d7 | Transactional Outbox |
| SUB-CANCEL-13?16 | ����E404�딻��Elivemode | FIXED | e3a2e476 | DB�N�G�� + needs_investigation |
| SUB-CANCEL-17 | ���[�X�������Stripe API���s | FIXED | d97b16d5 | cancelling�J�ڃQ�[�g + retrieve�� |
| SUB-CANCEL-18 | pending_cancel_job_id TOCTOU | FIXED | a2b8ce26 | PostgreSQL trigger v2 |
| BUILD-01 | SuperAdminGuard���O��� | FIXED | 41b78924 | SuperadminGuard�ɏC�� |
| AUTH-01 | adminId�U���h�~ | FIXED | e3a2e476 | JWT�R���ɕύX |

### Phase 3-A.4: null�ƍ��o�C�p�X

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| A4-01 | finalPrice=null�̃o�C�p�X | FIXED | bcd8614f | expected_amount_null�ԋp |
| A4-02 | amount_total=null�̖�����ʉ� | FIXED | bcd8614f | ���ۂɕύX |
| A4-03 | cancelled�\��ւ̌��ϊm�� | FIXED | f1d5694e | reservation_cancelled mismatch |

### Phase 3-A.5: �č��L�^�i����

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| A5-01 | recordPaymentDispute��try/catch | FIXED | 88fe0109 | ������INSERT���s��500 |
| A5-02 | livemode���� | FIXED | 88fe0109 | livedmode�J�����ǉ� |
| A5-03 | ON CONFLICT���� | FIXED | 0baad460 | �d���r���K�[�h |

### Phase 3-A.6: LINE�ʒm

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| A6-01 | �ʒm�����h�~ | FIXED | ed809177 | TX���paymentNotifyRetryAt�Z�b�g |
| A6-02 | ���s���M�h�~ | FIXED | c7523049 | updateMany��atomic claim |
| A6-03 | X-Line-Retry-Key�i���� | FIXED | c7523049 | VARCHAR(36)�J���� + �ė��p |
| A6-04 | LINE Retry Key�L������(24h��) | OPEN | - | 24h��͏d���ʒm�̉\���BLINE�̎d�l��h�~�s�BP2: ���e�͈͂Ɣ��f���邩�^�p���[���őΉ� |
| A6-05 | �ʒm���ʕs�����̏��� | VERIFIED | c7523049 | retryKey��ێ������܂܍Ď��s |

### Phase 3-B: �\��E���σ��C�t�T�C�N��

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| 3B-01 | cancelled�\��ւ̌��ϊ��� | FIXED | f1d5694e | reservation_cancelled dispute |
| 3B-02 | ��������O��Stripe���Ϗ�Ԋm�F | SPEC_REQUIRED | - | �\�񎩓�����^�C�~���O��Stripe�����ς�m�F���邩�͏��i�d�l����B����: �����ɓ����dispute�L�^ |
| 3B-03 | �������Checkout Session���� | VERIFIED | - | checkout.session.expired�C�x���g��M���ɏ����ς�(L.1016-1044) |
| 3B-04 | ���ςƎ���̋��� | VERIFIED | f1d5694e | reservation_cancelled mismatch��dispute�L�^�B��d�����Ȃ� |
| 3B-05 | waiting_payment�ȊO�ւ�Webhook | FIXED | f1d5694e | updateMany��0-row�X�V��reservation_cancelled�Ŗ����� |

### Phase 3-C: �ԋ����

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| REFUND-01 | ���s�ԋ�TOCTOU | FIXED | f1d5694e | FOR UPDATE + pending pre-insert |
| REFUND-02 | �p�����L�[��amount�ˑ� | FIXED | f1d5694e | UUID(pending record ID)�x�[�X |
| REFUND-RETRY-01 | �ڑ��^�C���A�E�g����pending�폜 | FIXED | b261bc56 | �����I4xx���ێ��̂ݍ폜 |
| REFUND-03 | Stripe�ԋ�������DB��Q | OPEN | - | pending row��stripeRefundId�Ȃ����v�Ǘ��ґΉ��BP2: �����␳�Ȃ� |
| REFUND-04 | pending/failed�ԋ�̏�ԓ��� | OPEN | - | �X�P�W���[���Ȃ��B�Ǘ��҂�stripeRefundId�Ŏ蓮�m�F�BP2 |

### Phase 3-D: �閧���Ǘ��Etest/live����

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| D-01 | stripeSecretKey��DB�ۑ� | VERIFIED | - | �}���`�e�i���g�\���̐݌v��̔��f�B�Í�����P2�ۑ� |
| D-02 | constructEvent���dummy�L�[ | VERIFIED | - | webhooks.constructEvent��API�L�[�s�g�p(�������؂̂�) |
| D-03 | livemode���� | VERIFIED | 88fe0109 | event.livedmode�ŕ����B�ԋ��Stripe���Ń��[�h�s��v���� |
| D-04 | �F�؏��ύX���̈��S�� | OPEN | - | tenant.stripeSecretKey�ύX���ɋ��L�[��Webhook�������f�Ȃ��BP2 |

### Phase 3-E: �T�u�X�N���v�V�����EPRO����

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| E-01 | assertPro: tenant.plan�m�F | VERIFIED | - | 'free'/null��u���b�N�ς� |
| E-02 | Stripe Product/Price�쐬�O��guard | VERIFIED | - | 143�s�ڂ�stripeAccountId�m�F�ς� |
| E-03 | �T�u�X�N���v�V������d�_��h�~ | OPEN | - | tenant.update��stripeSubscriptionId��㏑���B���T�u�����̉\���BP2: SUB-CANCEL-01�ŋ��T�u���Outbox���� |
| E-04 | PRO�����ƌ_���Ԃ̐����� | VERIFIED | - | assertPro��tenant.plan��Q�ƁBWebhook��plan�X�V�ς� |
| E-05 | Billing�����̙p���� | VERIFIED | - | stripe_webhook_events��UNIQUE+owner_token�ŕی� |

### Phase 3-F: Connect�ECOMIUPAY

| ID | ��e | ���� | �R�~�b�g | ���� |
|----|------|------|---------|------|
| F-01 | OAuth����stripeAccountId�㏑���h�~ | VERIFIED | - | updateMany WHERE stripeAccountId=null |
| F-02 | �ʃe�i���g�ւ̏d���R�t���h�~ | VERIFIED | - | findFirst + conflict check |
| F-03 | COMIUPAY��50�����y�[�W�l�[�V���� | OPEN | - | listConnectCharges: stripe.charges.list({limit:50})�ōő�50���̂݁BP2 |
| F-04 | �萔���ԋ���s | OPEN | - | feeRefund���s��catch+log�B�ڋq�ԋ�͐������邪�萔�����ԊҁBP2: �Ǘ��Ғʒm�Ȃ� |
| F-05 | PayPay�t�H�[���o�b�N | BLOCKED | - | ��PayPay�����m�F |
| F-06 | Connect�_��A�� | VERIFIED | - | stripeAccount�t��Webhook�͕ʌo�H�ŏ��� |

---

## 4. �e�X�g����

### �r���h
```
npm run build: EXIT 0 (PASS)
```

### �P�̃e�X�g
```
�ŏI: 377/389 PASS (12�� pre-existing comiu-pay mock�s���̂�)
  - stripe-webhook.controller.spec.ts: 65/65 (TC-012b, TC-012b(Direct) �V�K�ǉ�)
  - subscription-cancel-job.service.spec.ts: 33/33
  - scheduler.service.spec.ts: 7/7
  - refund.controller.spec.ts: 12/12
  - subscription.controller.spec.ts: �S�� PASS (assertPro mock�ǉ�)
  - comiu-pay.service.spec.ts: 12�� pre-existing FAIL (mock������, �{�u�����`�ŕύX�Ȃ�)
```

### P1/P2 �C���T�}�� (0f91324c)
```
P1 Session ID null bypass:
  - verifyCheckoutSession: stripeCheckoutSessionId=null �� SessionIdPendingError �� 503
  - Connect/Direct ���n���h���� markEventFailed + ServiceUnavailableException
  - 8�e�X�g��null��matching session ID�C��, TC-022���Ғl�X�V

P2 LINE Retry Key����:
  - scheduler.service.ts: retryKey �� sendPaymentComplete �̑�6�����Ƃ��ēn��
  - undefined/null �̏ꍇ�� UUID ���� + DB�i�������Ă���n��

subscription.controller 'assertPro' mock:
  - listPlans �� assertPro(tenantId) ��ĂԂ��� tenant.findUnique mock �ǉ�
```

### ��PostgreSQL�������� (stripe_verify_db)
```
Phase 3-A.4?3-A.8 / 3-A.6: 15/15 PASS
SUB-CANCEL-17/18: 8/8 PASS (Claude���Ȍ���)
LEASE-01: stale_business_updates=0 (Claude���Ȍ���)
```

---

## 5. �f�[�^�x�[�X��

| ���� | �l |
|------|-----|
| Docker�R���e�i | comiu_stripe_audit_db |
| DB�� | stripe_audit_db / stripe_verify_db |
| �|�[�g | 5435 |

### �K�p�ς݃}�C�O���[�V���� (�S16��)
1. 20261212000000_add_stripe_webhook_events
2. 20261212010000_add_stripe_payment_disputes
3. 20261212020000_add_webhook_event_lease
4. 20261212030000_add_livemode_to_webhook_pk
5. 20261212040000_add_dispute_unique_constraint
6. 20261214000000_add_subscription_cancel_job
7. 20261214010000_add_sub_cancel_job_skip_fields
8. 20261215000000_add_cancel_job_member_id_and_sub_lock
9. 20261215010000_add_dispute_livemode
10. 20261215020000_migration_safety_audit
11. 20261215030000_cancel_lock_trigger
12. 20261215040000_cancel_lock_trigger_insert_guard
13. 20261215050000_cancel_lock_same_sub_guard
14. 20261215060000_cancel_lock_trigger_v2
15. 20261216000000_add_payment_notify_retry_key

---

## 6. ��������� (P2�ȉ�)

| ID | ��e | �D��x | �Ή����j |
|----|------|--------|---------|
| A6-04 | LINE Retry Key 24h�����؂��̏d���ʒm | P2 | LINE�d�l��h�~�s�B�^�p���[���őΉ� |
| REFUND-03 | Stripe�ԋ�������DB��Q | P2 | �Ǘ��҂�stripeRefundId�Ŏ蓮�m�F |
| REFUND-04 | pending�ԋ�̎�����ԓ����Ȃ� | P2 | �X�P�W���[�������� |
| D-04 | �閧���ύX����Webhook���f�Ȃ� | P2 | �ؑ֎��͈ꎞ��~���K�v |
| E-03 | �T�u�X�N���v�V������d�_��̉\�� | P2 | SUB-CANCEL Outbox�ŋ��T�u��� |
| F-03 | COMIUPAY 50�����y�[�W�l�[�V���� | P2 | Stripe cursor pagination�őΉ��v |
| F-04 | �萔���ԋ���s���̊Ǘ��Ғʒm�Ȃ� | P2 | ���O�̂݁B�ʒm�@�\�v�ǉ� |
| F-05 | PayPay�t�H�[���o�b�N | BLOCKED | �������m�F |
| 3B-02 | ��������O��Stripe���Ϗ�Ԋm�F | SPEC_REQUIRED | ���i�d�l�̔��f���K�v |
| TEST_DEFECT 11�� | comiu-pay/subscription mock�s�� | TEST_DEFECT | �{�u�����`�ύX�Ȃ� |
| Schema Drift 4�J���� | �{��DB�ւ̎蓮�ǉ��J���� | P2 | �ʃt�F�[�Y�őΉ� |
| BOM ����129�� | �����}�C�O���[�V����BOM | P2 | �ʃt�F�[�Y�őΉ� |

---

## 7. Codex�Ɨ�������K�v�ȍ���

1. **LEASE-01 stale_business_updates=0**: ��PostgreSQL���s����
2. **SUB-CANCEL-17/18**: ��PostgreSQL+���T�[�r�X�Ċm�F
3. **REFUND-01/REFUND-RETRY-01**: ���s�ԋ����
4. **TC-012/013/016/017/019/022**: �Ɨ�Webhook����
5. **Phase 3-A.5**: INSERT���s����500�ԋp�m�F
6. **Phase 3-A.6**: TX commit��v���Z�X��~���X�P�W���[�����
7. **Phase 3-A.7**: �����f�[�^������ւ̓K�p�m�F

---

## 8. �{�ԃ����[�X�֎~����

Codex�Ɨ��������������܂ňȉ�����{���Ȃ�����:
- main�ւ�merge
- GitHub�ւ�push
- �{�ԃf�v���C
- �{��DB�ւ̏�������
- Stripe�{��API����

---

## Addendum: Phase P2�C�� + �ǉ����� (2026-12-16)

### P2 7���̑Ή��\

| ID | �e���͈� | �C����Փx | �{�ԃ����[�X�ւ̉e�� | �Ή� |
|----|---------|-----------|-------------------|------|
| A6-04 | LINE�ʒm�d��(24h��) | �C���s��(LINE�d�l) | ��: ���e�͈͓�A�^�p���[���Ή��� | OPEN(�d�l����) |
| REFUND-03 | �ԋ�������DB��Q | ��: �X�P�W���[���ǉ� | ��: �Ǘ��҂̎蓮�m�F���K�v | FIXED by F-04+RETRY-01 |
| REFUND-04 | pending�ԋ�̎������� | ��: �X�P�W���[���ǉ� | ��: feeRefundFailed�t���O�Ō��o�\ | PARTIAL(0edb534c) |
| D-04 | �閧���ύX���̈��S�� | ��: �A�[�L�e�N�`���ύX | ��: �ؑ֎��̉^�p�菇�őΉ��� | OPEN(�^�p�Ή�) |
| E-03 | �T�u�X�N���v�V������d�_�� | ��: UI�ύX�𔺂� | ��: SUB-CANCEL Outbox�ŋ��T�u���ς� | OPEN(SPEC_REQUIRED) |
| F-03 | COMIUPAY 50���� | ��: �y�[�W�l�[�V�����ǉ� | ��: 50�������Â��Ƀh���b�v����Ă��� | FIXED(0edb534c) |
| F-04 | �萔���ԋ���s�ʒm | ��: �t���O�ǉ� | ��: ���O�̂݁�DB�t���O�ŊǗ��ҏƉ�� | FIXED(0edb534c) |

### REFUND-RETRY-01 �����o�H�̊m�F

**����pending���R�[�h�E����p�����L�[�ł̍Ď��s:**
- �ڑ��^�C���A�E�g��: pending���R�[�h�ێ� (stripe_refund_id=NULL, status=pending)
- �Ǘ��҂����z�ōĎ��s: `SELECT...FOR UPDATE`���existing���R�[�h����o
- ����pending��ID��ė��p �� `idempotencyKey = refund-${existingPendingId}` (����)
- Stripe: ����p�����L�[�őO��̌��ʂ�Ԃ� (�p���ۏ�)
- **pending�����ŕ����s�\�ɂȂ�Ȃ�����**: �m�F�ς�

**Stripe�ԋ�������DB��Q (REFUND-03):**
- `stripe.createRefund`���� �� `prisma.refund.update`���s
- pending���R�[�h��stripeRefundId�Ȃ��Astatus=pending
- �Ď��s: ����pending���R�[�h���o �� ����p�����L�[��Stripe�Ăяo��
- Stripe�ԋp: ����refund ID��Ԃ� �� DB�X�V����
- **���������\**: �m�F�ς� (����pending���R�[�h�ė��p�݌v)

��������: 2/2 PASS (stripe_audit_db)

### 3B-02 �݌v: �\�񎩓�����O��Stripe���Ϗ�Ԋm�F

**�O��:** �����̗\���������E����d�l�͕ύX���Ȃ��B�����͎d�l���F��B

**�݌v:**

```
�\�񎩓�����g���K�[��:
  1. reservation.stripe_checkout_session_id �� NULL?
     �� Stripe�����ϊm�� �� �ʏ���������

  2. stripe_checkout_session_id ����:
     StripeService.retrieveCheckoutSession(sessionId) ��Ă�

     | Stripe����               | ����                                    |
     |--------------------------|----------------------------------------|
     | payment_status=paid      | ���ύς� �� verifyCheckoutSession ����s |
     |                          | ��v: �\��m��(reserved)�ɕύX           |
     |                          | �s��v: dispute�L�^ �� �Ǘ��Ҋm�F��       |
     | payment_status=unpaid    | Session�����m�F ��                       |
     |                          | status=expired: �ʏ���������           |
     |                          | status=open: ����ۗ�(�Ď��s�X�P�W���[��) |
     | StripeConnectionError    | ����ۗ� �� N����ɍĎ��s                 |
     | StripeInvalidRequestError| (session ID�s��) �� dispute�L�^          |

  3. ����ۗ��̊Ǘ�:
     reservation.cancel_check_retry_at �J�����ǉ�(SPEC_REQUIRED)
     �X�P�W���[����retry_at�o�ߕ���ď���
     �ő厎�s�񐔂𒴂����ꍇ �� �Ǘ��Ҋm�F��
```

**�K�v�ȃX�y�b�N�m�F����:**
- ����ۗ����̗\��̕\�����@�E���[�U�[�ʒm
- �ő�Ď��s�񐔁E�ۗ�����
- �ۗ����̐V�K�\���t��
- �Ǘ��҂ւ̒ʒm��i

**�d�l���F��̎����Ώۃt�@�C��:**
- `stripe.service.ts`: `retrieveCheckoutSession()` �ǉ�
- `scheduler.service.ts`: ����OStripe�m�F���W�b�N
- `migration`: `cancel_check_retry_at` �J�����ǉ�

### Stripe Sandbox�����ώ��� ������

**�K�v�Ȋ��ϐ� (�閧���͏o�͂��Ȃ�):**

| �ϐ��� | ��� | ��� |
|--------|------|------|
| `STRIPE_SECRET_KEY` | �v���b�g�t�H�[���閧�� (sk_test_...) | �v�ݒ� |
| `STRIPE_WEBHOOK_SECRET` | Billing Webhook�����V�[�N���b�g (whsec_...) | �v�ݒ� |
| `STRIPE_CONNECT_SECRET` | Connect Webhook�����V�[�N���b�g | �v�ݒ� |
| `STRIPE_CONNECT_CLIENT_ID` | OAuth Client ID (ca_...) | �v�ݒ� |
| `DATABASE_URL` | stripe_audit_db �ڑ������� | �ݒ�ς� |

**Webhook��M���@:**
```powershell
# Stripe CLI�Ń��[�J���]��
stripe listen --forward-to localhost:3021/api/stripe/billing
stripe listen --forward-to localhost:3021/api/stripe/connect
```

**Connect�������:**
- �ڑ��ς݃A�J�E���g (stripeAccountId) ���K�v
- `stripe connect accounts create` �܂��� Dashboard �ō쐬
- �e�i���g��stripeAccountId�ɐݒ�

**���m�F�̂��� BLOCKED �Ȏ�������:**
| ���� | ���R |
|------|------|
| �����ρE�ԋ�t���[ | ��Stripe Sandbox�L�[���ݒ� |
| Connect Webhook�o�H | �ڑ��ς݃A�J�E���g���쐬 |
| PayPay �t�H�[���o�b�N | PayPay Sandbox�L�[���ݒ� |
| LINE�ʒm�����M | LINE_CHANNEL_ACCESS_TOKEN���ݒ� |

**Stripe���b�N�Ŏ��{�\�Ȏ��� (�S113����):**
- Webhook�p�����E�ƍ��E�r������
- SUB-CANCEL-17/18
- �ԋ�TOCTOU�E�p����


---

## Phase 4: Stripe Sandbox 実決済試験結果

**実施日:** 2026-12-16  
**基準SHA:** 876cd3b58ba219dfdcf29a761522f735e131922b  
**環境:** comiu.link Sandbox (acct_1UirheDYYDuH3s4Z) / DB: stripe_audit_db (port 5435)

### 試験結果

| # | 試験項目 | 結果 | 備考 |
|---|---------|------|------|
| S-01 | Checkout 決済確定 → reservation reserved | PASS | waiting_payment→reserved, paid_at記録 |
| S-02 | checkout.session.completed Webhook 受信 | PASS | DB記録確認 (livemode=false, status=done) |
| S-03 | 金額不一致 Webhook | PASS | stripe_payment_disputes に amount_mismatch 記録 |
| S-04 | 署名無効テスト | PASS | HTTP 400 返却確認 |
| S-05 | 管理者返金実行 | PASS | re_3UnEHUDYYDuH3s4Z3Kwas8yh succeeded |
| S-06 | 返金後 Webhook (charge.refunded) | PASS | charge.refunded → DB記録確認 |
| S-07a | Connect Express Account 作成 | BLOCKED | Stripe Connect未有効化 |
| S-07b | Connect Webhook 経由決済 | PASS | mock acct / reservation→reserved確認 |
| S-07c | Connect 返金 | BLOCKED | mock accountへのStripe API接続不可 |
| S-08 | サブスクリプション PRO 契約 | PASS | tenant.plan=pro, sub_1UnEPRDYYDuH3s4ZBBSNS8dA |
| S-09 | 二重契約防止 | PASS | 409 Conflict 返却確認 |
| S-10 | サブスクリプション解約 | PASS | plan=free, subscription_id クリア |
| S-11 | Webhook 重複配信 | PASS | "Already processed" ログ・DB 1行維持 |
| S-12 | LINE 決済完了通知 | BLOCKED | LINE_CHANNEL_ACCESS_TOKEN 未設定 |

### PASS 10件 / BLOCKED 4件（S-07a/c含む）

### 追加確認項目（2026-12-16）

| 確認項目 | 結果 | 詳細 |
|---------|------|------|
| PRO 6,980円 現行料金一致 | PASS | price_1UnENODYYDuH3s4ZvtbIkxd6, unit_amount=6980, livemode=False |
| STANDARD 2,980円 現行料金一致 | PASS | price_1UnENNDYYDuH3s4ZpBQpgzoR, unit_amount=2980, livemode=False |
| Billing Webhook Secret経路 | PASS | STRIPE_BILLING_WEBHOOK_SECRET → /api/stripe-webhook/billing (line 295) |
| Connect Webhook Secret経路 | PASS | STRIPE_CONNECT_WEBHOOK_SECRET → /api/stripe-webhook/connect (line 509) |
| Direct Webhook Secret経路 | PASS | tenant.stripeWebhookSecret → /api/stripe-webhook/:tenantId (line 1202) |
| 全イベント livemode=false | PASS | 本番データなし確認済み |
| 本番DB影響なし | PASS | localhost:5435 (stripe_audit_db) のみ使用 |
| SUB-CANCEL-17 回帰 | PASS | stale_business_updates=0, 新所有者更新=1 (実PostgreSQL) |
| SUB-CANCEL-18 回帰 | PASS | app-level guard controller:785-796確認, 別sub_id切り替え許可 |
| Backend build | PASS | dist/main.js確認済み |
| Frontend build | PASS | next build成功 |
| 全単体テスト 389/389 | PASS | 26スイート回帰なし |
| Webhook DB整合性 | PASS | 全イベントlivemode=false, status=done |
| 予約状態整合性 | PASS | reserved:3, waiting_payment:1, cancelled:1 |
| 返金状態 | PASS | succeeded:1, pending:1 (reconcile対象) |
| 金額不一致記録 | PASS | amount_mismatch 1件 stripe_payment_disputesに記録 |
| Connect/Billingクライアント分離 | PASS (同一アカウント) | getConnectPlatformClient()→STRIPE_CONNECT_SECRET_KEY, 両者同一アカウント(acct_1UirheDYYDuH3s4Z)で検証 |
| Connect Webhook経路 (S-07b) | PASS (モック) | stripe_account=acct_sandbox_connect_01, reservation→reserved確認 |

**BLOCKED 理由:**
- S-07a: Express Account作成 — Stripe Connectダッシュボード未有効化 (acct_1UirheDYYDuH3s4Z)
- S-07c: Connect返金 — 実Connect accountなし
- S-07 OAuth: Connect Client ID未設定（意図的スキップ）
- S-12: LINE_CHANNEL_ACCESS_TOKEN 未設定

**残存リスク:**
- Billing/Connect が現在同一アカウント（`acct_1UirheDYYDuH3s4Z`）のため、実際の2アカウント分離はConnect有効化後に再検証が必要
- pending返金1件: `refunds`テーブルに存在、REFUND-RETRY-01対象

### 環境変数状況

| 変数名 | 状態 |
|--------|------|
| STRIPE_BILLING_SECRET_KEY | 設定済み (acct_1UirheDYYDuH3s4Z) |
| STRIPE_CONNECT_SECRET_KEY | 設定済み (同一アカウント — 本来別アカウント想定) |
| STRIPE_BILLING_WEBHOOK_SECRET | 設定済み (whsec_57...len=70) |
| STRIPE_CONNECT_WEBHOOK_SECRET | 設定済み (同値) |
| STRIPE_PRO_PRICE_ID | 設定済み (price_1UnENODYYDuH3s4ZvtbIkxd6) |
| STRIPE_STANDARD_PRICE_ID | 設定済み (price_1UnENNDYYDuH3s4ZpBQpgzoR) |
| STRIPE_CONNECT_CLIENT_ID | 未設定 (OAuth未実施) |

### DB 最終状態

```
event_type                    | status | livemode
checkout.session.completed    | done   | false
payment_intent.succeeded      | done   | false
charge.refunded               | done   | false
customer.subscription.deleted | done   | false
```

### livemode 分離確認

全イベント livemode=false のみ。本番データなし。

---

## Codex監査指摘修正（d1d3457f）

修正日: 2026-12-16  
親コミット: 0119bcd9

### 修正項目

| 分類 | 内容 | ファイル | 修正内容 |
|------|------|---------|---------|
| P1 | Connect Webhook Billing鍵依存 | stripe-webhook.controller.ts:515 | STRIPE_BILLING_SECRET_KEY → STRIPE_CONNECT_SECRET_KEY |
| P1 | SUB-CANCEL livemode判定基準 | subscription-cancel-job.service.ts:592 | STRIPE_BILLING_SECRET_KEY → STRIPE_CONNECT_SECRET_KEY |
| P2 | OAuth state HMAC署名鍵 | stripe-connect.controller.ts:25 | STRIPE_BILLING_SECRET_KEY → STRIPE_CONNECT_SECRET_KEY |
| E-03 | Webhook二重契約仕様不一致 | stripe-webhook.controller.ts:777-845 | active/past_due: 新サブキャンセル+dispute記録（旧維持）/ incomplete: 新サブキャンセル |

### 検証結果

- Backend build: **PASS**
- Frontend build: **PASS**  
- 単体回帰: **389/389 PASS** (26スイート)
- SUB-CANCEL-17/18: 回帰なし（既存テスト維持）

### 残存制約

- S-07a/c BLOCKED: Connect有効化未完了
- S-12 BLOCKED: LINE_CHANNEL_ACCESS_TOKEN未設定
- E-03 checkout.session.completed: DB上のUNIQUEインデックス（uq_member_sub_active）は任意追加として未適用