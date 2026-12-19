## ADDED Requirements
### Requirement: Reference pricing and visibility
The plaza SHALL separate reference prices from billing and enforce visibility server-side.

#### Scenario: Conversion and automatic protection
- **WHEN** a channel quotes 20 credits per million at rate 1.25, recharge 5 and USD/CNY 7
- **THEN** show ¥5.00 against $10 official, but only official when the official price is $0.50

#### Scenario: Override and missing prices
- **WHEN** the administrator hides a model or selects official-only
- **THEN** omit the hidden model or all local pricing details respectively, even without a catalog quote

#### Scenario: Subscription and exchange rate
- **WHEN** a group uses a subscription or no exchange rate is configured
- **THEN** never estimate local prices from balance recharge
