package com.example.demo.harness;

import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.shared.tenancy.TenantScoped;
import java.util.UUID;

/**
 * 元帳を開いたことを、後続の処理へ通知するイベント。
 *
 * @param ledgerId 開いた元帳の公開ID
 * @param tenantId 元帳を開いたテナント
 */
public record LedgerOpened(UUID ledgerId, TenantId tenantId) implements TenantScoped {}
