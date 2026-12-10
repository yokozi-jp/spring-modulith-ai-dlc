package com.example.demo.tenancy;

import java.util.List;
import java.util.Optional;

/** 利用者の所属の参照。 */
public interface TenancyQueries {

  /**
   * 利用者の所属を、テナントの名前の順に返す。所属がなければ空のリストを返す。
   *
   * @param userId アプリの利用者の ID
   */
  List<MembershipSummary> memberships(String userId);

  /**
   * 利用者の、指定したテナントへの所属を返す。所属がなければ空を返す。
   *
   * @param userId アプリの利用者の ID
   * @param tenantId テナントの ID
   */
  Optional<MembershipSummary> membership(String userId, String tenantId);

  /**
   * テナントに所属している利用者の 1 ページと全件の数、テナントのロック番号を返す。テナントがなければ空を返す。
   *
   * <p>最後のページより後ろの {@code page} は、空の一覧と全件の数を返す。{@code page} と {@code limit} は 1 以上で渡す。この
   * メソッドは範囲を検査しないので、Controller も他モジュールの呼び出し元も、渡す前に検査する。
   *
   * @param tenantId テナントの ID
   * @param page 読むページの番号。1 以上で、1 から数える
   * @param limit 1 ページの件数。1 以上
   */
  Optional<TenantMembersDetails> findMembers(String tenantId, int page, int limit);
}
