-- Staff QR kiosk manual codes and per-employee salary payment records.

ALTER TABLE public.employee_qr_credentials
  ADD COLUMN IF NOT EXISTS manual_code text;

UPDATE public.employee_qr_credentials
SET manual_code = upper(substr(md5(id::text), 1, 6))
WHERE manual_code IS NULL;

ALTER TABLE public.employee_qr_credentials
  ADD CONSTRAINT employee_qr_credentials_manual_code_format
  CHECK (manual_code IS NULL OR manual_code ~ '^[A-Z0-9]{6}$');

CREATE UNIQUE INDEX IF NOT EXISTS idx_eqr_manual_code_active
  ON public.employee_qr_credentials (manual_code)
  WHERE is_active = true AND manual_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.branch_salary_employee_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    restaurant_id uuid NOT NULL,
    employee_id uuid NOT NULL,
    month_key text NOT NULL,
    approved_hours numeric(10,2) DEFAULT 0 NOT NULL,
    hourly_rate numeric(10,2),
    base_salary numeric(12,2) DEFAULT 0 NOT NULL,
    bonus_amount numeric(12,2) DEFAULT 0 NOT NULL,
    salary_total numeric(12,2) DEFAULT 0 NOT NULL,
    currency text DEFAULT 'JPY'::text NOT NULL,
    comment text,
    expense_id uuid,
    paid_by uuid,
    paid_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT branch_salary_employee_payments_pkey PRIMARY KEY (id),
    CONSTRAINT branch_salary_employee_payments_month_key_check CHECK (month_key ~ '^\d{4}-\d{2}$'),
    CONSTRAINT branch_salary_employee_payments_bonus_nonnegative CHECK (bonus_amount >= 0),
    CONSTRAINT branch_salary_employee_payments_salary_nonnegative CHECK (salary_total >= 0),
    CONSTRAINT branch_salary_employee_payments_restaurant_employee_month_key UNIQUE (restaurant_id, employee_id, month_key),
    CONSTRAINT branch_salary_employee_payments_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE,
    CONSTRAINT branch_salary_employee_payments_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE,
    CONSTRAINT branch_salary_employee_payments_expense_id_fkey FOREIGN KEY (expense_id) REFERENCES public.expenses(id) ON DELETE SET NULL,
    CONSTRAINT branch_salary_employee_payments_paid_by_fkey FOREIGN KEY (paid_by) REFERENCES public.users(id)
);

CREATE INDEX IF NOT EXISTS idx_branch_salary_employee_payments_restaurant_month
  ON public.branch_salary_employee_payments (restaurant_id, month_key);

CREATE INDEX IF NOT EXISTS idx_branch_salary_employee_payments_employee
  ON public.branch_salary_employee_payments (employee_id, month_key);

ALTER TABLE public.branch_salary_employee_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenant can manage branch salary employee payments" ON public.branch_salary_employee_payments;
CREATE POLICY "Tenant can manage branch salary employee payments"
ON public.branch_salary_employee_payments
USING (
  restaurant_id = public.get_user_restaurant_id()
  AND public.user_has_restaurant_role(restaurant_id, ARRAY['owner'::text, 'manager'::text])
)
WITH CHECK (
  restaurant_id = public.get_user_restaurant_id()
  AND public.user_has_restaurant_role(restaurant_id, ARRAY['owner'::text, 'manager'::text])
);

DROP TRIGGER IF EXISTS trg_branch_salary_employee_payments_updated_at ON public.branch_salary_employee_payments;
CREATE TRIGGER trg_branch_salary_employee_payments_updated_at
BEFORE UPDATE ON public.branch_salary_employee_payments
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
