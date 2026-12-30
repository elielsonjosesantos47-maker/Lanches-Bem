CREATE TABLE IF NOT EXISTS private.admin_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  summary text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.admin_activity_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.admin_activity_logs FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX IF NOT EXISTS admin_activity_logs_created_at_idx
  ON private.admin_activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS admin_activity_logs_entity_idx
  ON private.admin_activity_logs (entity_type, created_at DESC);

CREATE OR REPLACE FUNCTION private.capture_admin_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_email text;
  v_action text;
  v_entity_type text;
  v_entity_id text;
  v_summary text;
  v_old_data jsonb;
  v_new_data jsonb;
  v_order_ref text;
  v_status_changed boolean;
  v_payment_changed boolean;
BEGIN
  v_actor_id := auth.uid();

  IF v_actor_id IS NULL OR NOT private.is_admin() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  v_actor_email := NULLIF(auth.jwt() ->> 'email', '');

  IF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'orders' THEN
    IF TG_OP <> 'UPDATE' THEN
      RETURN NEW;
    END IF;

    v_status_changed := OLD.status IS DISTINCT FROM NEW.status;
    v_payment_changed :=
      OLD.payment_status IS DISTINCT FROM NEW.payment_status OR
      OLD.payment_method IS DISTINCT FROM NEW.payment_method OR
      OLD.paid_at IS DISTINCT FROM NEW.paid_at OR
      OLD.refunded_amount IS DISTINCT FROM NEW.refunded_amount;

    IF NOT v_status_changed AND NOT v_payment_changed THEN
      RETURN NEW;
    END IF;

    v_order_ref := COALESCE(
      NEW.daily_order_number::text,
      NEW.order_number::text,
      OLD.daily_order_number::text,
      OLD.order_number::text,
      '—'
    );

    v_entity_type := 'order';
    v_entity_id := NEW.id::text;

    IF v_status_changed AND v_payment_changed THEN
      v_action := 'order_updated';
    ELSIF v_status_changed THEN
      v_action := 'order_status_changed';
    ELSE
      v_action := 'order_payment_changed';
    END IF;

    v_summary := 'Pedido #' || v_order_ref || ': ';
    IF v_status_changed THEN
      v_summary := v_summary || 'status ' ||
        COALESCE(OLD.status, '—') || ' → ' || COALESCE(NEW.status, '—');
    END IF;
    IF v_payment_changed THEN
      IF v_status_changed THEN
        v_summary := v_summary || '; ';
      END IF;
      v_summary := v_summary || 'pagamento ' ||
        COALESCE(OLD.payment_status, '—') || ' → ' ||
        COALESCE(NEW.payment_status, '—');
      IF OLD.refunded_amount IS DISTINCT FROM NEW.refunded_amount THEN
        v_summary := v_summary || ' (estorno: R$ ' ||
          COALESCE(OLD.refunded_amount, 0)::text || ' → R$ ' ||
          COALESCE(NEW.refunded_amount, 0)::text || ')';
      END IF;
    END IF;

    v_old_data := jsonb_build_object(
      'status', OLD.status,
      'payment_status', OLD.payment_status,
      'payment_method', OLD.payment_method,
      'paid_at', OLD.paid_at,
      'refunded_amount', OLD.refunded_amount
    );
    v_new_data := jsonb_build_object(
      'status', NEW.status,
      'payment_status', NEW.payment_status,
      'payment_method', NEW.payment_method,
      'paid_at', NEW.paid_at,
      'refunded_amount', NEW.refunded_amount
    );

  ELSIF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'expenses' THEN
    v_entity_type := 'expense';

    IF TG_OP = 'INSERT' THEN
      v_entity_id := NEW.id::text;
      v_action := 'expense_created';
      v_summary := 'Despesa cadastrada: ' || NEW.description;
      v_new_data := jsonb_build_object(
        'expense_date', NEW.expense_date,
        'description', NEW.description,
        'category', NEW.category,
        'expense_type', NEW.expense_type,
        'amount', NEW.amount
      );
    ELSIF TG_OP = 'UPDATE' THEN
      v_entity_id := NEW.id::text;
      v_action := 'expense_updated';
      v_summary := 'Despesa alterada: ' || NEW.description;
      v_old_data := jsonb_build_object(
        'expense_date', OLD.expense_date,
        'description', OLD.description,
        'category', OLD.category,
        'expense_type', OLD.expense_type,
        'amount', OLD.amount
      );
      v_new_data := jsonb_build_object(
        'expense_date', NEW.expense_date,
        'description', NEW.description,
        'category', NEW.category,
        'expense_type', NEW.expense_type,
        'amount', NEW.amount
      );
    ELSE
      v_entity_id := OLD.id::text;
      v_action := 'expense_deleted';
      v_summary := 'Despesa excluída: ' || OLD.description;
      v_old_data := jsonb_build_object(
        'expense_date', OLD.expense_date,
        'description', OLD.description,
        'category', OLD.category,
        'expense_type', OLD.expense_type,
        'amount', OLD.amount
      );
    END IF;

  ELSIF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'store_settings' THEN
    IF TG_OP <> 'UPDATE' THEN
      RETURN NEW;
    END IF;

    IF OLD.manual_mode IS NOT DISTINCT FROM NEW.manual_mode
       AND OLD.timezone IS NOT DISTINCT FROM NEW.timezone
       AND OLD.weekly_schedule IS NOT DISTINCT FROM NEW.weekly_schedule
       AND OLD.closed_message IS NOT DISTINCT FROM NEW.closed_message THEN
      RETURN NEW;
    END IF;

    v_entity_type := 'store_settings';
    v_entity_id := NEW.id::text;
    v_action := 'store_settings_updated';
    v_summary := 'Configurações de funcionamento da loja atualizadas';
    v_old_data := jsonb_build_object(
      'manual_mode', OLD.manual_mode,
      'timezone', OLD.timezone,
      'weekly_schedule', OLD.weekly_schedule,
      'closed_message', OLD.closed_message
    );
    v_new_data := jsonb_build_object(
      'manual_mode', NEW.manual_mode,
      'timezone', NEW.timezone,
      'weekly_schedule', NEW.weekly_schedule,
      'closed_message', NEW.closed_message
    );

  ELSIF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'products' THEN
    v_entity_type := 'product';

    IF TG_OP = 'INSERT' THEN
      v_entity_id := NEW.id::text;
      v_action := 'product_created';
      v_summary := 'Produto cadastrado: ' || NEW.name;
      v_new_data := jsonb_build_object(
        'name', NEW.name, 'category', NEW.category,
        'price', NEW.price, 'available', NEW.available
      );
    ELSIF TG_OP = 'UPDATE' THEN
      v_entity_id := NEW.id::text;
      IF OLD.name IS NOT DISTINCT FROM NEW.name
         AND OLD.category IS NOT DISTINCT FROM NEW.category
         AND OLD.price IS NOT DISTINCT FROM NEW.price
         AND OLD.available IS NOT DISTINCT FROM NEW.available THEN
        RETURN NEW;
      END IF;
      v_action := 'product_updated';
      v_summary := 'Produto alterado: ' || NEW.name;
      v_old_data := jsonb_build_object(
        'name', OLD.name, 'category', OLD.category,
        'price', OLD.price, 'available', OLD.available
      );
      v_new_data := jsonb_build_object(
        'name', NEW.name, 'category', NEW.category,
        'price', NEW.price, 'available', NEW.available
      );
    ELSE
      v_entity_id := OLD.id::text;
      v_action := 'product_deleted';
      v_summary := 'Produto excluído: ' || OLD.name;
      v_old_data := jsonb_build_object(
        'name', OLD.name, 'category', OLD.category,
        'price', OLD.price, 'available', OLD.available
      );
    END IF;
  ELSE
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  INSERT INTO private.admin_activity_logs (
    actor_id, actor_email, action, entity_type, entity_id,
    summary, old_data, new_data
  ) VALUES (
    v_actor_id, v_actor_email, v_action, v_entity_type, v_entity_id,
    v_summary, v_old_data, v_new_data
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.capture_admin_activity() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS audit_orders_admin_changes ON public.orders;
CREATE TRIGGER audit_orders_admin_changes
AFTER UPDATE OF status, payment_status, payment_method, paid_at, refunded_amount
ON public.orders
FOR EACH ROW EXECUTE FUNCTION private.capture_admin_activity();

DROP TRIGGER IF EXISTS audit_expenses_admin_changes ON public.expenses;
CREATE TRIGGER audit_expenses_admin_changes
AFTER INSERT OR UPDATE OR DELETE ON public.expenses
FOR EACH ROW EXECUTE FUNCTION private.capture_admin_activity();

DROP TRIGGER IF EXISTS audit_store_settings_admin_changes ON public.store_settings;
CREATE TRIGGER audit_store_settings_admin_changes
AFTER UPDATE ON public.store_settings
FOR EACH ROW EXECUTE FUNCTION private.capture_admin_activity();

DROP TRIGGER IF EXISTS audit_products_admin_changes ON public.products;
CREATE TRIGGER audit_products_admin_changes
AFTER INSERT OR UPDATE OR DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION private.capture_admin_activity();

CREATE OR REPLACE FUNCTION public.admin_list_activity_log(
  p_limit integer DEFAULT 150,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  created_at timestamptz,
  actor_email text,
  action text,
  entity_type text,
  entity_id text,
  summary text,
  old_data jsonb,
  new_data jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    l.id, l.created_at, l.actor_email, l.action, l.entity_type,
    l.entity_id, l.summary, l.old_data, l.new_data
  FROM private.admin_activity_logs AS l
  WHERE (p_from IS NULL OR l.created_at >= (p_from::timestamp AT TIME ZONE 'America/Maceio'))
    AND (p_to IS NULL OR l.created_at < ((p_to + 1)::timestamp AT TIME ZONE 'America/Maceio'))
  ORDER BY l.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 150), 1), 500);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_activity_log(integer, date, date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_activity_log(integer, date, date)
  TO authenticated;
