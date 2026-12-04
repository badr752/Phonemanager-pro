-- ============================================================================
-- PhoneManager Pro - Transactional Database Functions & RPCs
-- Ensures atomic stock deduction, offline idempotency, transfer approval,
-- accurate COGS/net profit calculation, and automatic audit logging.
-- ============================================================================

-- 1. Auto-generate unique internal product code (PM-XXXXXX)
CREATE OR REPLACE FUNCTION public.generate_internal_product_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.internal_code IS NULL OR NEW.internal_code = '' THEN
    NEW.internal_code := 'PM-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 8));
  END IF;
  IF NEW.qr_code IS NULL OR NEW.qr_code = '' THEN
    NEW.qr_code := 'PMP-QR-' || NEW.internal_code;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_products_internal_code ON public.products;
CREATE TRIGGER trg_products_internal_code
  BEFORE INSERT ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.generate_internal_product_code();

-- 2. Audit log helper RPC
CREATE OR REPLACE FUNCTION public.log_audit_event(
  p_operation_type TEXT,
  p_table_name TEXT DEFAULT NULL,
  p_record_id TEXT DEFAULT NULL,
  p_store_id UUID DEFAULT NULL,
  p_previous_values JSONB DEFAULT NULL,
  p_new_values JSONB DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.audit_logs (
    user_id, store_id, operation_type, table_name, record_id, previous_values, new_values
  ) VALUES (
    auth.uid(), p_store_id, p_operation_type, p_table_name, p_record_id, p_previous_values, p_new_values
  );
END;
$$;

-- 3. Atomic POS Sale Registration (Supports Offline Sync Idempotency via client_tx_id)
CREATE OR REPLACE FUNCTION public.register_sale_atomic(
  p_store_id UUID,
  p_customer_id UUID,
  p_discount_amount NUMERIC,
  p_tax_amount NUMERIC,
  p_paid_amount NUMERIC,
  p_payment_method TEXT,
  p_items JSONB,
  p_client_tx_id UUID DEFAULT NULL,
  p_is_offline_sync BOOLEAN DEFAULT FALSE,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_sale_id UUID;
  v_sale_id UUID;
  v_invoice_number TEXT;
  v_subtotal NUMERIC(14,2) := 0;
  v_total_amount NUMERIC(14,2) := 0;
  v_payment_status TEXT;
  v_item JSONB;
  v_product_id UUID;
  v_imei_id UUID;
  v_qty INTEGER;
  v_unit_price NUMERIC(14,2);
  v_unit_cost NUMERIC(14,2);
  v_line_discount NUMERIC(14,2);
  v_line_total NUMERIC(14,2);
  v_prev_qty INTEGER;
  v_new_qty INTEGER;
  v_warranty_months INTEGER;
  v_balance_due NUMERIC(14,2);
BEGIN
  -- Permission & store access check
  IF NOT public.has_permission('pos.sell') OR NOT public.user_has_store_access(p_store_id) THEN
    RAISE EXCEPTION 'Unauthorized: You do not have permission to register sales in this store.';
  END IF;

  -- Idempotency check for offline sync
  IF p_client_tx_id IS NOT NULL THEN
    SELECT id INTO v_existing_sale_id FROM public.sales WHERE client_tx_id = p_client_tx_id;
    IF v_existing_sale_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'status', 'duplicate_ignored',
        'sale_id', v_existing_sale_id,
        'message', 'Transaction already synchronized.'
      );
    END IF;
  END IF;

  -- Calculate subtotal from items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::INTEGER;
    v_unit_price := (v_item->>'unit_price')::NUMERIC;
    v_line_discount := COALESCE((v_item->>'discount_amount')::NUMERIC, 0);
    v_subtotal := v_subtotal + GREATEST(0, (v_qty * v_unit_price) - v_line_discount);
  END LOOP;

  v_total_amount := GREATEST(0, v_subtotal - COALESCE(p_discount_amount, 0) + COALESCE(p_tax_amount, 0));

  IF p_paid_amount >= v_total_amount THEN
    v_payment_status := 'paid';
  ELSIF p_paid_amount > 0 THEN
    v_payment_status := 'partial';
  ELSE
    v_payment_status := 'unpaid';
  END IF;

  v_invoice_number := 'INV-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 6));

  INSERT INTO public.sales (
    invoice_number, client_tx_id, store_id, customer_id, employee_id,
    subtotal, discount_amount, tax_amount, total_amount, paid_amount,
    payment_method, payment_status, is_offline_sync, notes
  ) VALUES (
    v_invoice_number, p_client_tx_id, p_store_id, p_customer_id, auth.uid(),
    v_subtotal, COALESCE(p_discount_amount, 0), COALESCE(p_tax_amount, 0), v_total_amount, p_paid_amount,
    p_payment_method, v_payment_status, p_is_offline_sync, p_notes
  ) RETURNING id INTO v_sale_id;

  -- Process each sale item & deduct inventory atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_imei_id := NULLIF(v_item->>'imei_record_id', '')::UUID;
    v_qty := (v_item->>'quantity')::INTEGER;
    v_unit_price := (v_item->>'unit_price')::NUMERIC;
    v_line_discount := COALESCE((v_item->>'discount_amount')::NUMERIC, 0);
    v_line_total := GREATEST(0, (v_qty * v_unit_price) - v_line_discount);

    -- Lock inventory row
    SELECT quantity INTO v_prev_qty
    FROM public.inventory
    WHERE store_id = p_store_id AND product_id = v_product_id
    FOR UPDATE;

    IF v_prev_qty IS NULL OR v_prev_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for product % in store % (available: %, requested: %)',
        v_product_id, p_store_id, COALESCE(v_prev_qty, 0), v_qty;
    END IF;

    -- Fetch acquisition cost & warranty duration
    IF v_imei_id IS NOT NULL THEN
      SELECT purchase_cost INTO v_unit_cost FROM public.imei_records WHERE id = v_imei_id AND store_id = p_store_id AND status = 'in_stock' FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'IMEI unit % is not available in stock for this store.', v_imei_id;
      END IF;
      UPDATE public.imei_records SET status = 'sold', warranty_status = 'active', updated_at = NOW() WHERE id = v_imei_id;
      UPDATE public.product_units SET status = 'sold', warranty_status = 'active', updated_at = NOW()
        WHERE id = (SELECT product_unit_id FROM public.imei_records WHERE id = v_imei_id);
    ELSE
      SELECT purchase_price INTO v_unit_cost FROM public.products WHERE id = v_product_id;
    END IF;

    SELECT warranty_duration_months INTO v_warranty_months FROM public.products WHERE id = v_product_id;

    INSERT INTO public.sale_items (
      sale_id, product_id, imei_record_id, quantity, unit_cost, unit_price, discount_amount, line_total
    ) VALUES (
      v_sale_id, v_product_id, v_imei_id, v_qty, v_unit_cost, v_unit_price, v_line_discount, v_line_total
    );

    v_new_qty := v_prev_qty - v_qty;
    UPDATE public.inventory SET quantity = v_new_qty, updated_at = NOW()
    WHERE store_id = p_store_id AND product_id = v_product_id;

    INSERT INTO public.inventory_movements (
      store_id, product_id, imei_record_id, movement_type, quantity_change,
      previous_quantity, new_quantity, unit_cost, reference_type, reference_id, reason, performed_by
    ) VALUES (
      p_store_id, v_product_id, v_imei_id, 'sale', -v_qty,
      v_prev_qty, v_new_qty, v_unit_cost, 'sale', v_sale_id, 'POS Sale ' || v_invoice_number, auth.uid()
    );

    -- Auto-create warranty record for serialized devices when customer is attached
    IF v_imei_id IS NOT NULL AND p_customer_id IS NOT NULL AND COALESCE(v_warranty_months, 0) > 0 THEN
      INSERT INTO public.warranties (
        warranty_number, store_id, sale_id, product_id, imei_record_id, customer_id,
        start_date, expiration_date, status, repair_status
      ) VALUES (
        'WRN-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 8)),
        p_store_id, v_sale_id, v_product_id, v_imei_id, p_customer_id,
        CURRENT_DATE, (CURRENT_DATE + (v_warranty_months || ' months')::INTERVAL)::DATE, 'active', 'none'
      );
    END IF;
  END LOOP;

  -- Record payment & update customer balance if applicable
  IF p_paid_amount > 0 THEN
    INSERT INTO public.payments (
      store_id, payment_direction, customer_id, sale_id, amount, payment_method, reference_note, recorded_by
    ) VALUES (
      p_store_id, 'customer_in', p_customer_id, v_sale_id, LEAST(p_paid_amount, v_total_amount),
      CASE WHEN p_payment_method IN ('cash', 'card', 'bank_transfer', 'mobile_pay') THEN p_payment_method ELSE 'cash' END,
      'Payment for ' || v_invoice_number, auth.uid()
    );
  END IF;

  IF p_customer_id IS NOT NULL THEN
    v_balance_due := GREATEST(0, v_total_amount - p_paid_amount);
    UPDATE public.customers
    SET total_spent = total_spent + v_total_amount,
        outstanding_balance = outstanding_balance + v_balance_due,
        updated_at = NOW()
    WHERE id = p_customer_id;
  END IF;

  PERFORM public.log_audit_event(
    'SALE_CREATED', 'sales', v_sale_id::TEXT, p_store_id, NULL,
    jsonb_build_object('invoice_number', v_invoice_number, 'total_amount', v_total_amount, 'paid_amount', p_paid_amount)
  );

  RETURN jsonb_build_object(
    'status', 'created',
    'sale_id', v_sale_id,
    'invoice_number', v_invoice_number,
    'total_amount', v_total_amount
  );
END;
$$;

-- 4. Atomic Stock Transfer Approval / Rejection
CREATE OR REPLACE FUNCTION public.approve_stock_transfer(p_transfer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transfer RECORD;
  v_item RECORD;
  v_src_qty INTEGER;
  v_dst_qty INTEGER;
  v_unit_cost NUMERIC(14,2);
BEGIN
  SELECT * INTO v_transfer FROM public.stock_transfers WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transfer not found.';
  END IF;

  IF v_transfer.status <> 'pending' THEN
    RAISE EXCEPTION 'Transfer is already %.', v_transfer.status;
  END IF;

  IF NOT public.has_permission('transfers.approve') OR NOT public.user_has_store_access(v_transfer.destination_store_id) THEN
    RAISE EXCEPTION 'Unauthorized: Only the destination store manager or admin can approve this transfer.';
  END IF;

  FOR v_item IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = p_transfer_id
  LOOP
    SELECT quantity INTO v_src_qty FROM public.inventory
    WHERE store_id = v_transfer.source_store_id AND product_id = v_item.product_id FOR UPDATE;

    IF v_src_qty IS NULL OR v_src_qty < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient source stock for product %', v_item.product_id;
    END IF;

    SELECT purchase_price INTO v_unit_cost FROM public.products WHERE id = v_item.product_id;

    -- Deduct source store
    UPDATE public.inventory SET quantity = quantity - v_item.quantity, updated_at = NOW()
    WHERE store_id = v_transfer.source_store_id AND product_id = v_item.product_id;

    INSERT INTO public.inventory_movements (
      store_id, product_id, imei_record_id, movement_type, quantity_change,
      previous_quantity, new_quantity, unit_cost, reference_type, reference_id, reason, performed_by
    ) VALUES (
      v_transfer.source_store_id, v_item.product_id, v_item.imei_record_id, 'transfer_out', -v_item.quantity,
      v_src_qty, v_src_qty - v_item.quantity, v_unit_cost, 'stock_transfer', p_transfer_id,
      'Transfer out ' || v_transfer.transfer_number, auth.uid()
    );

    -- Credit destination store
    INSERT INTO public.inventory (store_id, product_id, quantity)
    VALUES (v_transfer.destination_store_id, v_item.product_id, 0)
    ON CONFLICT (store_id, product_id) DO NOTHING;

    SELECT quantity INTO v_dst_qty FROM public.inventory
    WHERE store_id = v_transfer.destination_store_id AND product_id = v_item.product_id FOR UPDATE;

    UPDATE public.inventory SET quantity = v_dst_qty + v_item.quantity, updated_at = NOW()
    WHERE store_id = v_transfer.destination_store_id AND product_id = v_item.product_id;

    INSERT INTO public.inventory_movements (
      store_id, product_id, imei_record_id, movement_type, quantity_change,
      previous_quantity, new_quantity, unit_cost, reference_type, reference_id, reason, performed_by
    ) VALUES (
      v_transfer.destination_store_id, v_item.product_id, v_item.imei_record_id, 'transfer_in', v_item.quantity,
      v_dst_qty, v_dst_qty + v_item.quantity, v_unit_cost, 'stock_transfer', p_transfer_id,
      'Transfer in ' || v_transfer.transfer_number, auth.uid()
    );

    -- Move IMEI unit to destination store
    IF v_item.imei_record_id IS NOT NULL THEN
      UPDATE public.imei_records
      SET store_id = v_transfer.destination_store_id, status = 'in_stock', updated_at = NOW()
      WHERE id = v_item.imei_record_id;

      UPDATE public.product_units
      SET store_id = v_transfer.destination_store_id, status = 'in_stock', updated_at = NOW()
      WHERE id = (SELECT product_unit_id FROM public.imei_records WHERE id = v_item.imei_record_id);
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
  SET status = 'approved', reviewed_by = auth.uid(), reviewed_at = NOW()
  WHERE id = p_transfer_id;

  PERFORM public.log_audit_event(
    'TRANSFER_APPROVED', 'stock_transfers', p_transfer_id::TEXT, v_transfer.destination_store_id,
    jsonb_build_object('status', 'pending'), jsonb_build_object('status', 'approved')
  );

  RETURN jsonb_build_object('status', 'approved', 'transfer_id', p_transfer_id);
END;
$$;

-- 5. Atomic Inventory Adjustment (Stock In / Damaged / Lost / Correction)
CREATE OR REPLACE FUNCTION public.adjust_inventory_atomic(
  p_store_id UUID,
  p_product_id UUID,
  p_quantity_change INTEGER,
  p_movement_type TEXT,
  p_reason TEXT,
  p_imei_record_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_qty INTEGER;
  v_new_qty INTEGER;
  v_unit_cost NUMERIC(14,2);
BEGIN
  IF NOT public.has_permission('inventory.manage') OR NOT public.user_has_store_access(p_store_id) THEN
    RAISE EXCEPTION 'Unauthorized inventory modification.';
  END IF;

  INSERT INTO public.inventory (store_id, product_id, quantity)
  VALUES (p_store_id, p_product_id, 0)
  ON CONFLICT (store_id, product_id) DO NOTHING;

  SELECT quantity INTO v_prev_qty FROM public.inventory
  WHERE store_id = p_store_id AND product_id = p_product_id FOR UPDATE;

  v_new_qty := v_prev_qty + p_quantity_change;
  IF v_new_qty < 0 THEN
    RAISE EXCEPTION 'Resulting stock cannot be negative (current: %, change: %)', v_prev_qty, p_quantity_change;
  END IF;

  SELECT purchase_price INTO v_unit_cost FROM public.products WHERE id = p_product_id;

  UPDATE public.inventory SET quantity = v_new_qty, updated_at = NOW()
  WHERE store_id = p_store_id AND product_id = p_product_id;

  IF p_imei_record_id IS NOT NULL AND p_movement_type IN ('damaged', 'lost') THEN
    UPDATE public.imei_records SET status = p_movement_type, updated_at = NOW() WHERE id = p_imei_record_id;
  END IF;

  INSERT INTO public.inventory_movements (
    store_id, product_id, imei_record_id, movement_type, quantity_change,
    previous_quantity, new_quantity, unit_cost, reference_type, reason, performed_by
  ) VALUES (
    p_store_id, p_product_id, p_imei_record_id, p_movement_type, p_quantity_change,
    v_prev_qty, v_new_qty, COALESCE(v_unit_cost, 0), 'manual_adjustment', p_reason, auth.uid()
  );

  PERFORM public.log_audit_event(
    'INVENTORY_ADJUSTED', 'inventory', p_product_id::TEXT, p_store_id,
    jsonb_build_object('quantity', v_prev_qty),
    jsonb_build_object('quantity', v_new_qty, 'movement_type', p_movement_type, 'reason', p_reason)
  );

  RETURN jsonb_build_object('previous_quantity', v_prev_qty, 'new_quantity', v_new_qty);
END;
$$;

-- 6. Atomic Return / Refund Processing
CREATE OR REPLACE FUNCTION public.process_return_atomic(
  p_sale_item_id UUID,
  p_quantity INTEGER,
  p_return_type TEXT,
  p_restock_condition TEXT,
  p_refund_amount NUMERIC,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item RECORD;
  v_sale RECORD;
  v_prev_qty INTEGER;
  v_return_id UUID;
  v_return_number TEXT;
BEGIN
  SELECT * INTO v_item FROM public.sale_items WHERE id = p_sale_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale item not found.'; END IF;

  SELECT * INTO v_sale FROM public.sales WHERE id = v_item.sale_id FOR UPDATE;
  IF NOT public.has_permission('pos.refund') OR NOT public.user_has_store_access(v_sale.store_id) THEN
    RAISE EXCEPTION 'Unauthorized to process returns in this store.';
  END IF;

  IF p_quantity <= 0 OR (v_item.returned_quantity + p_quantity) > v_item.quantity THEN
    RAISE EXCEPTION 'Invalid return quantity.';
  END IF;

  v_return_number := 'RET-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 5));

  INSERT INTO public.returns (
    return_number, sale_id, sale_item_id, store_id, product_id, imei_record_id,
    quantity, return_type, restock_condition, refund_amount, reason, processed_by
  ) VALUES (
    v_return_number, v_sale.id, v_item.id, v_sale.store_id, v_item.product_id, v_item.imei_record_id,
    p_quantity, p_return_type, p_restock_condition, p_refund_amount, p_reason, auth.uid()
  ) RETURNING id INTO v_return_id;

  UPDATE public.sale_items SET returned_quantity = returned_quantity + p_quantity WHERE id = p_sale_item_id;

  IF p_restock_condition = 'resellable' THEN
    SELECT quantity INTO v_prev_qty FROM public.inventory
    WHERE store_id = v_sale.store_id AND product_id = v_item.product_id FOR UPDATE;

    UPDATE public.inventory SET quantity = v_prev_qty + p_quantity, updated_at = NOW()
    WHERE store_id = v_sale.store_id AND product_id = v_item.product_id;

    INSERT INTO public.inventory_movements (
      store_id, product_id, imei_record_id, movement_type, quantity_change,
      previous_quantity, new_quantity, unit_cost, reference_type, reference_id, reason, performed_by
    ) VALUES (
      v_sale.store_id, v_item.product_id, v_item.imei_record_id, 'return', p_quantity,
      v_prev_qty, v_prev_qty + p_quantity, v_item.unit_cost, 'return', v_return_id, p_reason, auth.uid()
    );

    IF v_item.imei_record_id IS NOT NULL THEN
      UPDATE public.imei_records SET status = 'in_stock', updated_at = NOW() WHERE id = v_item.imei_record_id;
    END IF;
  ELSE
    IF v_item.imei_record_id IS NOT NULL THEN
      UPDATE public.imei_records SET status = 'damaged', updated_at = NOW() WHERE id = v_item.imei_record_id;
    END IF;
  END IF;

  UPDATE public.sales
  SET status = CASE WHEN status = 'completed' THEN 'partially_returned' ELSE status END,
      updated_at = NOW()
  WHERE id = v_sale.id;

  PERFORM public.log_audit_event(
    'RETURN_PROCESSED', 'returns', v_return_id::TEXT, v_sale.store_id, NULL,
    jsonb_build_object('return_number', v_return_number, 'refund_amount', p_refund_amount, 'condition', p_restock_condition)
  );

  RETURN jsonb_build_object('status', 'processed', 'return_id', v_return_id, 'return_number', v_return_number);
END;
$$;

-- 7. Accurate Financial Summary RPC (Revenue vs COGS vs Gross Profit vs Net Profit)
CREATE OR REPLACE FUNCTION public.get_financial_summary(
  p_store_id UUID DEFAULT NULL,
  p_start_date TIMESTAMPTZ DEFAULT (DATE_TRUNC('month', NOW())),
  p_end_date TIMESTAMPTZ DEFAULT NOW()
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gross_revenue NUMERIC(14,2) := 0;
  v_discounts NUMERIC(14,2) := 0;
  v_returns_total NUMERIC(14,2) := 0;
  v_cogs NUMERIC(14,2) := 0;
  v_expenses NUMERIC(14,2) := 0;
  v_customer_debts NUMERIC(14,2) := 0;
  v_supplier_debts NUMERIC(14,2) := 0;
  v_gross_profit NUMERIC(14,2) := 0;
  v_net_profit NUMERIC(14,2) := 0;
BEGIN
  IF p_store_id IS NOT NULL AND NOT public.user_has_store_access(p_store_id) THEN
    RAISE EXCEPTION 'Unauthorized store financial access.';
  END IF;

  SELECT
    COALESCE(SUM(s.total_amount), 0),
    COALESCE(SUM(s.discount_amount), 0)
  INTO v_gross_revenue, v_discounts
  FROM public.sales s
  WHERE s.status <> 'void'
    AND s.sold_at BETWEEN p_start_date AND p_end_date
    AND (
      (p_store_id IS NOT NULL AND s.store_id = p_store_id)
      OR (p_store_id IS NULL AND (public.is_super_admin() OR s.store_id IN (SELECT public.get_user_store_ids())))
    );

  SELECT COALESCE(SUM(r.refund_amount), 0)
  INTO v_returns_total
  FROM public.returns r
  WHERE r.created_at BETWEEN p_start_date AND p_end_date
    AND (
      (p_store_id IS NOT NULL AND r.store_id = p_store_id)
      OR (p_store_id IS NULL AND (public.is_super_admin() OR r.store_id IN (SELECT public.get_user_store_ids())))
    );

  -- COGS uses net sold quantity (quantity - returned_quantity for resellable returns)
  SELECT COALESCE(SUM((si.quantity - si.returned_quantity) * si.unit_cost), 0)
  INTO v_cogs
  FROM public.sale_items si
  JOIN public.sales s ON s.id = si.sale_id
  WHERE s.status <> 'void'
    AND s.sold_at BETWEEN p_start_date AND p_end_date
    AND (
      (p_store_id IS NOT NULL AND s.store_id = p_store_id)
      OR (p_store_id IS NULL AND (public.is_super_admin() OR s.store_id IN (SELECT public.get_user_store_ids())))
    );

  SELECT COALESCE(SUM(e.amount), 0)
  INTO v_expenses
  FROM public.expenses e
  WHERE e.expense_date BETWEEN p_start_date::DATE AND p_end_date::DATE
    AND (
      (p_store_id IS NOT NULL AND e.store_id = p_store_id)
      OR (p_store_id IS NULL AND (public.is_super_admin() OR e.store_id IN (SELECT public.get_user_store_ids())))
    );

  SELECT COALESCE(SUM(c.outstanding_balance), 0)
  INTO v_customer_debts
  FROM public.customers c
  WHERE (p_store_id IS NULL OR c.store_id = p_store_id);

  SELECT COALESCE(SUM(sup.outstanding_balance), 0)
  INTO v_supplier_debts
  FROM public.suppliers sup;

  v_gross_profit := (v_gross_revenue - v_returns_total) - v_cogs;
  v_net_profit := v_gross_profit - v_expenses;

  RETURN jsonb_build_object(
    'gross_revenue', v_gross_revenue,
    'discounts', v_discounts,
    'returns_total', v_returns_total,
    'net_revenue', v_gross_revenue - v_returns_total,
    'cogs', v_cogs,
    'gross_profit', v_gross_profit,
    'operating_expenses', v_expenses,
    'net_profit', v_net_profit,
    'customer_debts', v_customer_debts,
    'supplier_debts', v_supplier_debts
  );
END;
$$;
