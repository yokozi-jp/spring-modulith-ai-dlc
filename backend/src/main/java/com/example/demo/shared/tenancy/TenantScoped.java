package com.example.demo.shared.tenancy;

/**
 * 発生したテナントを運ぶイベント。
 *
 * <p>{@code @ApplicationModuleListener} の引数のイベントは、この型を実装する。受け取る側のトランザクションが始まる時点で、{@code
 * TenantListenerAspect} がこのテナントを {@link TenantContext} に束縛する。
 */
public interface TenantScoped {

  /** イベントが発生したテナント。 */
  TenantId tenantId();
}
