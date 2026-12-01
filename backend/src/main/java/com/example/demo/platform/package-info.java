/** 起動クラス以外の機能横断の設定（認証、Web、API エラー契約、観測）を持つ横断モジュール。 */
@ApplicationModule(allowedDependencies = "shared :: *")
@NullMarked
package com.example.demo.platform;

import org.jspecify.annotations.NullMarked;
import org.springframework.modulith.ApplicationModule;
