package com.example.demo.harness.application;

import java.util.UUID;

/**
 * 元帳の最初の明細を記録するユースケースの入力。
 *
 * @param ledgerId 明細を記録する元帳の公開ID
 */
public record RecordLedgerEntryCommand(UUID ledgerId) {}
