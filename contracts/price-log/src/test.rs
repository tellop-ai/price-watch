//! One test for each promise of the price log contract: the publish, the price
//! now, a record, the 30 records kept, and every refusal, each limit exactly on
//! it and one on each side. The price service is a stand-in that answers as the
//! real one does; other stand-ins are what a wrong or changed service would be.
//! No test reaches the network or reads a file.
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{
        storage::Instance as _, Address as _, AuthorizedFunction, AuthorizedInvocation, EnvTestConfig, Ledger as _,
        MockAuth, MockAuthInvoke,
    },
    vec,
    xdr::{AccountId, FromXdr, PublicKey, ScAddress, ToXdr, Uint256},
    Bytes, IntoVal, String, TryFromVal, Val,
};

// ------------------------------------------------------------ the stand-ins

/// A stand-in for the price service. It answers the two calls this contract
/// makes as the real service does, with what a test told it to hold.
#[contract]
pub struct StandInPriceService;

#[contracttype]
enum StandInKey {
    StandInDecimals,
    StandInPrice,
}

#[contractimpl]
impl StandInPriceService {
    /// Test only: what the stand-in answers from now on.
    pub fn hold(e: Env, decimals: u32, price: Option<PriceData>) {
        e.storage().instance().set(&StandInKey::StandInDecimals, &decimals);
        match price {
            Some(price) => e.storage().instance().set(&StandInKey::StandInPrice, &price),
            None => e.storage().instance().remove(&StandInKey::StandInPrice),
        }
    }

    /// As the real service: how many decimals its prices have.
    pub fn decimals(e: Env) -> u32 {
        e.storage().instance().get(&StandInKey::StandInDecimals).unwrap()
    }

    /// As the real service: a price only for what it knows, here `XLM` alone.
    pub fn lastprice(e: Env, asset: Asset) -> Option<PriceData> {
        if asset != Asset::Other(symbol_short!("XLM")) {
            return None;
        }
        e.storage().instance().get(&StandInKey::StandInPrice)
    }
}

/// A price service that changed: the same two names, other answers.
mod changed {
    use soroban_sdk::{contract, contractimpl, Env, String};

    use crate::Asset;

    #[contract]
    pub struct ChangedPriceService;

    #[contractimpl]
    impl ChangedPriceService {
        /// Text where the count of decimals was.
        pub fn decimals(e: Env) -> String {
            String::from_str(&e, "fourteen")
        }

        /// A bare number where the price and its time were.
        pub fn lastprice(_e: Env, _asset: Asset) -> u32 {
            7
        }
    }
}

/// A price service that keeps its decimals but answers a price of another shape.
mod half_changed {
    use soroban_sdk::{contract, contractimpl, Env};

    use crate::Asset;

    #[contract]
    pub struct HalfChangedPriceService;

    #[contractimpl]
    impl HalfChangedPriceService {
        /// The count of decimals, as before.
        pub fn decimals(_e: Env) -> u32 {
            14
        }

        /// The price alone, without its time.
        pub fn lastprice(_e: Env, _asset: Asset) -> i128 {
            11_112_968_528_664
        }
    }
}

/// A price service whose price record has other fields than this contract's `PriceData`.
mod other_fields {
    use soroban_sdk::{contract, contractimpl, contracttype, Env};

    use crate::Asset;

    /// The price and its time, and one field more between them.
    #[contracttype]
    pub struct PriceWithSource {
        pub price: i128,
        pub source: u32,
        pub timestamp: u64,
    }

    #[contract]
    pub struct OneMoreField;

    #[contractimpl]
    impl OneMoreField {
        pub fn decimals(_e: Env) -> u32 {
            14
        }

        pub fn lastprice(_e: Env, _asset: Asset) -> Option<PriceWithSource> {
            Some(PriceWithSource { price: 11_112_968_528_664, source: 1, timestamp: 1_796_411_700 })
        }
    }

    /// The price, and its time under another name.
    #[contracttype]
    pub struct PriceWithTime {
        pub price: i128,
        pub time: u64,
    }

    #[contract]
    pub struct RenamedField;

    #[contractimpl]
    impl RenamedField {
        pub fn decimals(_e: Env) -> u32 {
            14
        }

        pub fn lastprice(_e: Env, _asset: Asset) -> Option<PriceWithTime> {
            Some(PriceWithTime { price: 11_112_968_528_664, time: 1_796_411_700 })
        }
    }
}

// ------------------------------------------------------------------ helpers

/// The answer the real service gave on 2026-12-04: about 0.1111 US dollars for
/// 1 XLM, with 14 decimals, set at 19:15:00 UTC.
const LIVE_PRICE: i128 = 11_112_968_528_664;
const LIVE_DECIMALS: u32 = 14;
const LIVE_PRICED_AT: u64 = 1_796_411_700;

/// Ledger counts written out here, not taken from the contract, so a change to its lifetime (30 days) or to its
/// top-up line (29 days) fails a test: t18 holds the lifetime, t25 and t26 hold the line.
const ONE_DAY: u32 = 17_280;
const THIRTY_DAYS: u32 = 30 * ONE_DAY;

/// A test environment that writes no snapshot files.
fn new_env() -> Env {
    Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false })
}

/// A wallet's address (`G...`), made from fixed bytes: no key belongs to it, and no account is at it.
fn a_wallet(e: &Env) -> Address {
    let account = AccountId(PublicKey::PublicKeyTypeEd25519(Uint256([7; 32])));
    Address::try_from_val(e, &ScAddress::Account(account)).unwrap()
}

/// Publishes the contract with its one value, as Tellop's publish does: no signature is mocked yet.
fn publish(e: &Env, price_service: &Address) -> Address {
    e.register(PriceLog, PriceLogArgs::__constructor(price_service))
}

/// The stand-in service holding the live price, and the price log published
/// with its address. No signature is mocked unless a test asks for it.
struct Fixture {
    e: Env,
    service: StandInPriceServiceClient<'static>,
    id: Address,
    log: PriceLogClient<'static>,
}

impl Fixture {
    fn new() -> Self {
        let e = new_env();
        let service_id = e.register(StandInPriceService, ());
        let service = StandInPriceServiceClient::new(&e, &service_id);
        service.hold(&LIVE_DECIMALS, &Some(PriceData { price: LIVE_PRICE, timestamp: LIVE_PRICED_AT }));
        // Registered before any signature is mocked: a constructor that asked for one fails here, as at publish.
        let id = publish(&e, &service_id);
        let log = PriceLogClient::new(&e, &id);
        Fixture { e, service, id, log }
    }

    /// The same, with every signature mocked: for tests that are not about who signed.
    fn signed() -> Self {
        let f = Fixture::new();
        f.e.mock_all_auths();
        f
    }

    /// The service now answers `price`, set at `priced_at`, with the live decimals.
    fn service_holds(&self, price: i128, priced_at: u64) {
        self.service.hold(&LIVE_DECIMALS, &Some(PriceData { price, timestamp: priced_at }));
    }

    fn instance_ttl(&self) -> u32 {
        self.e.as_contract(&self.id, || self.e.storage().instance().get_ttl())
    }
}

// --------------------------------------------------------------- publishing

#[test]
fn t01_publish_asks_no_signature_stores_the_price_service_and_starts_with_no_records() {
    let e = new_env();
    let service = Address::generate(&e);
    // Nothing is mocked: a constructor that asked for any signature would fail this register.
    let id = publish(&e, &service);
    let log = PriceLogClient::new(&e, &id);
    assert_eq!(log.price_service(), service);
    assert_eq!(log.records().len(), 0);
    // The constructor only stores its value: it never asks the service, so a service that is not there does not stop a publish.
    assert!(e.auths().is_empty());
}

// ------------------------------------------------------------ the price now

#[test]
fn t02_the_price_now_is_the_services_price_decimals_and_time_and_nothing_is_stored_or_signed() {
    // No signature is mocked: a reading asks for none.
    let f = Fixture::new();
    assert_eq!(
        f.log.price_now(),
        PriceNow { price: LIVE_PRICE, decimals: LIVE_DECIMALS, priced_at: LIVE_PRICED_AT }
    );
    assert!(f.e.auths().is_empty());
    assert_eq!(f.log.records().len(), 0);
    // The reading follows the service: a new price there is the price now here.
    f.service_holds(LIVE_PRICE + 1, LIVE_PRICED_AT + 300);
    assert_eq!(
        f.log.price_now(),
        PriceNow { price: LIVE_PRICE + 1, decimals: LIVE_DECIMALS, priced_at: LIVE_PRICED_AT + 300 }
    );
}

#[test]
fn t03_the_decimals_are_the_services_own_and_each_record_keeps_the_ones_of_its_time() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    for decimals in [0_u32, 7, 14, 18] {
        f.service.hold(&decimals, &Some(PriceData { price: 5, timestamp: LIVE_PRICED_AT }));
        assert_eq!(f.log.price_now().decimals, decimals);
        assert_eq!(f.log.record_price(&ada).decimals, decimals);
    }
    let kept: std::vec::Vec<u32> = f.log.records().iter().map(|record| record.decimals).collect();
    assert_eq!(kept, [0, 7, 14, 18]);
}

#[test]
fn t21_a_price_with_at_most_38_decimals_is_taken_and_one_with_more_is_no_price() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    // Exactly on the limit: the smallest price there is, taken.
    f.service.hold(&38, &Some(PriceData { price: 1, timestamp: LIVE_PRICED_AT }));
    assert_eq!(f.log.price_now().decimals, 38);
    assert_eq!(f.log.record_price(&ada).decimals, 38);
    // One past it, and the largest count there is: the service's answer is not a price, and nothing is stored.
    for decimals in [39_u32, u32::MAX] {
        f.service.hold(&decimals, &Some(PriceData { price: 1, timestamp: LIVE_PRICED_AT }));
        assert_eq!(f.log.try_price_now(), Err(Ok(Error::ServiceDidNotAnswer)));
        assert_eq!(f.log.try_record_price(&ada), Err(Ok(Error::ServiceDidNotAnswer)));
    }
    assert_eq!(f.log.records().len(), 1);
}

#[test]
fn t22_a_price_is_taken_however_old_and_each_record_keeps_the_services_time_beside_the_networks() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    // Ten years after the service set its price, that price is still "the price now", and it is recorded.
    let ten_years: u64 = 10 * 365 * 86_400;
    f.e.ledger().set_timestamp(LIVE_PRICED_AT + ten_years);
    assert_eq!(f.log.price_now().priced_at, LIVE_PRICED_AT);
    let old = f.log.record_price(&ada);
    // The record says how old the price was: its two times are ten years apart.
    assert_eq!((old.priced_at, old.recorded_at), (LIVE_PRICED_AT, LIVE_PRICED_AT + ten_years));

    // The service's time is passed on as it comes: no time at all, a time ahead of the network's, the last one there is.
    f.e.ledger().set_timestamp(LIVE_PRICED_AT);
    for priced_at in [0, LIVE_PRICED_AT + 1, u64::MAX] {
        f.service_holds(LIVE_PRICE, priced_at);
        assert_eq!(f.log.price_now().priced_at, priced_at);
        let stored = f.log.record_price(&ada);
        assert_eq!((stored.priced_at, stored.recorded_at), (priced_at, LIVE_PRICED_AT));
    }
    assert_eq!(f.log.records().len(), 4);
}

// ----------------------------------------------------------------- a record

#[test]
fn t04_a_record_stores_the_price_with_the_time_and_the_caller_and_answers_what_it_stored() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    // The network's time, 40 seconds after the service set its price.
    f.e.ledger().set_timestamp(LIVE_PRICED_AT + 40);
    let stored = f.log.record_price(&ada);
    assert_eq!(
        stored,
        PriceRecord {
            price: LIVE_PRICE,
            decimals: LIVE_DECIMALS,
            priced_at: LIVE_PRICED_AT,
            recorded_at: LIVE_PRICED_AT + 40,
            recorded_by: ada.clone(),
        }
    );
    assert_eq!(f.log.records(), vec![&f.e, stored]);
}

#[test]
fn t05_records_are_kept_oldest_first_each_with_its_own_price_time_and_caller() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    let bo = Address::generate(&f.e);
    f.e.ledger().set_timestamp(LIVE_PRICED_AT + 40);
    f.log.record_price(&ada);
    // Five minutes on, the service has a new price, and another wallet records it.
    f.service_holds(LIVE_PRICE - 9, LIVE_PRICED_AT + 300);
    f.e.ledger().set_timestamp(LIVE_PRICED_AT + 310);
    f.log.record_price(&bo);
    // The same wallet records the same price again one second later: a record of its own.
    f.e.ledger().set_timestamp(LIVE_PRICED_AT + 311);
    f.log.record_price(&bo);

    let records = f.log.records();
    assert_eq!(records.len(), 3);
    let read = |i: u32| {
        let r = records.get(i).unwrap();
        (r.price, r.priced_at, r.recorded_at, r.recorded_by)
    };
    assert_eq!(read(0), (LIVE_PRICE, LIVE_PRICED_AT, LIVE_PRICED_AT + 40, ada));
    assert_eq!(read(1), (LIVE_PRICE - 9, LIVE_PRICED_AT + 300, LIVE_PRICED_AT + 310, bo.clone()));
    assert_eq!(read(2), (LIVE_PRICE - 9, LIVE_PRICED_AT + 300, LIVE_PRICED_AT + 311, bo));
}

#[test]
fn t06_the_last_30_records_are_kept_and_one_more_removes_the_oldest() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    // Record number `n` has the price `n`, so each record says which one it is.
    let record = |n: i128| {
        f.service_holds(n, LIVE_PRICED_AT);
        f.log.record_price(&ada);
    };
    let prices = || -> std::vec::Vec<i128> { f.log.records().iter().map(|record| record.price).collect() };

    for n in 1..=29 {
        record(n);
    }
    // One below the limit: all 29 are there.
    assert_eq!(prices(), (1..=29).collect::<std::vec::Vec<i128>>());
    record(30);
    // Exactly on the limit: all 30 are there, the first still first.
    assert_eq!(prices(), (1..=30).collect::<std::vec::Vec<i128>>());
    record(31);
    // One past the limit: still 30, the oldest gone and the newest last.
    assert_eq!(prices(), (2..=31).collect::<std::vec::Vec<i128>>());
    record(32);
    assert_eq!(prices(), (3..=32).collect::<std::vec::Vec<i128>>());
}

// --------------------------------------------------------------- who may call

#[test]
fn t07_a_caller_who_did_not_sign_is_refused_and_nothing_is_stored() {
    // No signature is mocked.
    let f = Fixture::new();
    let ada = Address::generate(&f.e);
    assert!(f.log.try_record_price(&ada).is_err());
    assert_eq!(f.log.records().len(), 0);
}

#[test]
fn t08_nobody_records_in_another_wallets_name() {
    let f = Fixture::new();
    let ada = Address::generate(&f.e);
    let bo = Address::generate(&f.e);
    let signs = |signer: &Address, named: &Address| {
        f.log
            .mock_auths(&[MockAuth {
                address: signer,
                invoke: &MockAuthInvoke {
                    contract: &f.id,
                    fn_name: "record_price",
                    args: (named.clone(),).into_val(&f.e),
                    sub_invokes: &[],
                },
            }])
            .try_record_price(named)
            .is_ok()
    };
    // Ada signs a record that names Bo as the caller: Bo did not sign, so it is refused.
    assert!(!signs(&ada, &bo));
    assert_eq!(f.log.records().len(), 0);
    // Ada signs her own record: stored under her wallet.
    assert!(signs(&ada, &ada));
    assert_eq!(f.log.records().get(0).unwrap().recorded_by, ada);
}

#[test]
fn t09_a_record_needs_the_callers_signature_and_no_other() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    f.log.record_price(&ada);
    // One signature in all: the caller's, for this call. Asking the price service needs none.
    assert_eq!(
        f.e.auths(),
        std::vec![(
            ada.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    f.id.clone(),
                    Symbol::new(&f.e, "record_price"),
                    (ada.clone(),).into_val(&f.e),
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
}

// ----------------------------------------------------------------- refusals

#[test]
fn t10_the_refusals_keep_their_numbers() {
    // The app's pages give each number its own words.
    assert_eq!(Error::ServiceDidNotAnswer as u32, 900);
    assert_eq!(Error::NoPrice as u32, 901);
    assert_eq!(Error::PriceNotPositive as u32, 902);
}

#[test]
fn t11_a_service_with_no_price_for_xlm_is_refused_and_the_records_stay_as_they_were() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    f.log.record_price(&ada);
    let before = f.log.records();

    f.service.hold(&LIVE_DECIMALS, &None);
    assert_eq!(f.log.try_price_now(), Err(Ok(Error::NoPrice)));
    assert_eq!(f.log.try_record_price(&ada), Err(Ok(Error::NoPrice)));
    assert_eq!(f.log.records(), before);

    // The service has a price again: the next record goes in after the first.
    f.service_holds(LIVE_PRICE, LIVE_PRICED_AT + 300);
    f.log.record_price(&ada);
    assert_eq!(f.log.records().len(), 2);
}

#[test]
fn t12_a_price_of_zero_or_less_is_refused_and_a_price_of_one_is_recorded() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    // One below zero, and exactly zero: refused, nothing stored.
    for price in [-1_i128, 0, i128::MIN] {
        f.service_holds(price, LIVE_PRICED_AT);
        assert_eq!(f.log.try_price_now(), Err(Ok(Error::PriceNotPositive)));
        assert_eq!(f.log.try_record_price(&ada), Err(Ok(Error::PriceNotPositive)));
        assert_eq!(f.log.records().len(), 0);
    }
    // One above zero, and the largest price there is: recorded.
    f.service_holds(1, LIVE_PRICED_AT);
    assert_eq!(f.log.price_now().price, 1);
    assert_eq!(f.log.record_price(&ada).price, 1);
    f.service_holds(i128::MAX, LIVE_PRICED_AT);
    assert_eq!(f.log.record_price(&ada).price, i128::MAX);
    assert_eq!(f.log.records().len(), 2);
}

#[test]
fn t13_a_price_service_that_is_gone_is_this_contracts_own_refusal() {
    let e = new_env();
    // An address where no contract is: the service after a reset of the test network.
    let gone = Address::generate(&e);
    let id = publish(&e, &gone);
    e.mock_all_auths();
    let log = PriceLogClient::new(&e, &id);
    assert_eq!(log.try_price_now(), Err(Ok(Error::ServiceDidNotAnswer)));
    assert_eq!(log.try_record_price(&Address::generate(&e)), Err(Ok(Error::ServiceDidNotAnswer)));
    assert_eq!(log.records().len(), 0);
}

#[test]
fn t14_a_price_service_without_the_two_calls_or_with_other_answers_is_the_same_refusal() {
    let e = new_env();
    // A contract that has neither call: another price log.
    let other_log = publish(&e, &Address::generate(&e));
    // The two names, but text for the decimals and a number for the price.
    let changed = e.register(changed::ChangedPriceService, ());
    // The decimals as before, but a bare number where the price and its time were.
    let half_changed = e.register(half_changed::HalfChangedPriceService, ());
    for service in [other_log, changed, half_changed] {
        let id = publish(&e, &service);
        e.mock_all_auths();
        let log = PriceLogClient::new(&e, &id);
        assert_eq!(log.try_price_now(), Err(Ok(Error::ServiceDidNotAnswer)));
        assert_eq!(log.try_record_price(&Address::generate(&e)), Err(Ok(Error::ServiceDidNotAnswer)));
        assert_eq!(log.records().len(), 0);
    }
}

#[test]
fn t23_a_wallets_address_or_the_test_moneys_contract_as_the_price_service_is_the_same_refusal() {
    let e = new_env();
    // A wallet has no calls. Tellop's Stellar page takes a wallet's address for the value, and the publish goes
    // through, because the constructor only stores it.
    let wallet = a_wallet(&e);
    // A contract that is built into the network, like the test money's: it is no price service either.
    let money = e.register_stellar_asset_contract_v2(Address::generate(&e)).address();
    for service in [wallet, money] {
        let id = publish(&e, &service);
        e.mock_all_auths();
        let log = PriceLogClient::new(&e, &id);
        assert_eq!(log.price_service(), service);
        assert_eq!(log.try_price_now(), Err(Ok(Error::ServiceDidNotAnswer)));
        assert_eq!(log.try_record_price(&Address::generate(&e)), Err(Ok(Error::ServiceDidNotAnswer)));
        assert_eq!(log.records().len(), 0);
    }
}

#[test]
fn t24_a_price_record_with_other_fields_stops_the_call_with_no_number() {
    let e = new_env();
    // One field more, and one field under another name: the answer cannot be read as this contract's `PriceData`.
    // This is the one fault of the service that is not refusal 900: the whole call stops, and nothing is stored.
    let one_more = e.register(other_fields::OneMoreField, ());
    let renamed = e.register(other_fields::RenamedField, ());
    for service in [one_more, renamed] {
        let id = publish(&e, &service);
        e.mock_all_auths();
        let log = PriceLogClient::new(&e, &id);
        // `Err(Err(..))` is a stop with no number of this contract's; `Err(Ok(..))` would be one of its refusals.
        assert!(matches!(log.try_price_now(), Err(Err(_))));
        assert!(matches!(log.try_record_price(&Address::generate(&e)), Err(Err(_))));
        assert_eq!(log.records().len(), 0);
    }
}

// ------------------------------------------- the service's own input and answer

/// `Asset::Other("XLM")` as the live service was asked on the test network on
/// 2026-12-04, byte for byte: a list of the two symbols `Other` and `XLM`.
const XLM_AS_THE_SERVICE_READS_IT: [u8; 40] = [
    0, 0, 0, 16, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 15, 0, 0, 0, 5, 79, 116, 104, 101, 114, 0, 0, 0, 0, 0, 0, 15, 0, 0,
    0, 3, 88, 76, 77, 0,
];

/// What the live service answered to `lastprice` then, byte for byte: a map of
/// `price` and `timestamp`.
const A_LIVE_ANSWER: [u8; 80] = [
    0, 0, 0, 17, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 15, 0, 0, 0, 5, 112, 114, 105, 99, 101, 0, 0, 0, 0, 0, 0, 10, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 10, 27, 112, 138, 163, 24, 0, 0, 0, 15, 0, 0, 0, 9, 116, 105, 109, 101, 115, 116, 97, 109,
    112, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 107, 19, 17, 52,
];

/// The live service's answer for an asset it has no price for: nothing.
const A_LIVE_NOTHING: [u8; 4] = [0, 0, 0, 1];

#[test]
fn t15_the_contract_asks_for_xlm_exactly_as_the_live_service_reads_it() {
    let e = new_env();
    assert_eq!(Asset::Other(PRICED_ASSET).to_xdr(&e), Bytes::from_array(&e, &XLM_AS_THE_SERVICE_READS_IT));
}

#[test]
fn t16_the_live_services_answers_read_as_this_contracts_price() {
    let e = new_env();
    let answer = Option::<PriceData>::from_xdr(&e, &Bytes::from_array(&e, &A_LIVE_ANSWER)).unwrap();
    assert_eq!(answer, Some(PriceData { price: LIVE_PRICE, timestamp: LIVE_PRICED_AT }));
    let nothing = Option::<PriceData>::from_xdr(&e, &Bytes::from_array(&e, &A_LIVE_NOTHING)).unwrap();
    assert_eq!(nothing, None);
}

#[test]
fn t17_the_stand_in_has_a_price_for_xlm_only_so_the_contract_asked_for_xlm() {
    let f = Fixture::new();
    let xlm = Asset::Other(symbol_short!("XLM"));
    assert_eq!(f.service.lastprice(&xlm), Some(PriceData { price: LIVE_PRICE, timestamp: LIVE_PRICED_AT }));
    assert_eq!(f.service.lastprice(&Asset::Other(symbol_short!("BTC"))), None);
    assert_eq!(f.service.lastprice(&Asset::Stellar(f.id.clone())), None);
    // The contract's reading has the price, so the asset it asked for was XLM.
    assert_eq!(f.log.price_now().price, LIVE_PRICE);
}

// ---------------------------------------------------------------- lifetimes

#[test]
fn t18_publish_and_every_record_keep_the_contract_alive_for_30_days_and_a_reading_does_not() {
    let f = Fixture::signed();
    assert_eq!(f.instance_ttl(), THIRTY_DAYS);
    let ada = Address::generate(&f.e);
    // Two days on: the lifetime has dropped below the top-up line.
    let two_days_later = |f: &Fixture| {
        f.e.ledger().set_sequence_number(f.e.ledger().sequence() + 2 * ONE_DAY);
        assert_eq!(f.instance_ttl(), THIRTY_DAYS - 2 * ONE_DAY);
    };
    two_days_later(&f);
    f.log.record_price(&ada);
    assert_eq!(f.instance_ttl(), THIRTY_DAYS);
    // A reading changes nothing, so it tops nothing up.
    two_days_later(&f);
    f.log.price_now();
    f.log.records();
    f.log.price_service();
    assert_eq!(f.instance_ttl(), THIRTY_DAYS - 2 * ONE_DAY);
    // A refused record tops nothing up either.
    f.service.hold(&LIVE_DECIMALS, &None);
    assert!(f.log.try_record_price(&ada).is_err());
    assert_eq!(f.instance_ttl(), THIRTY_DAYS - 2 * ONE_DAY);
}

#[test]
fn t25_a_record_with_one_ledger_more_than_29_days_left_tops_nothing_up() {
    let f = Fixture::signed();
    // One ledger short of a day after the publish: 29 days and one ledger are left, just above the top-up line.
    f.e.ledger().set_sequence_number(f.e.ledger().sequence() + ONE_DAY - 1);
    assert_eq!(f.instance_ttl(), 29 * ONE_DAY + 1);
    f.log.record_price(&Address::generate(&f.e));
    assert_eq!(f.instance_ttl(), 29 * ONE_DAY + 1);
}

#[test]
fn t26_a_record_with_exactly_29_days_left_or_one_ledger_less_tops_up_to_30_days() {
    for below in [0_u32, 1] {
        let f = Fixture::signed();
        f.e.ledger().set_sequence_number(f.e.ledger().sequence() + ONE_DAY + below);
        assert_eq!(f.instance_ttl(), 29 * ONE_DAY - below);
        f.log.record_price(&Address::generate(&f.e));
        assert_eq!(f.instance_ttl(), THIRTY_DAYS);
    }
}

// ------------------------------------------------- the calls as a page makes them

#[test]
fn t19_every_call_answers_by_its_name_with_the_input_kinds_a_page_can_pass() {
    let f = Fixture::signed();
    let ada = Address::generate(&f.e);
    f.e.ledger().set_timestamp(LIVE_PRICED_AT + 40);
    let none: soroban_sdk::Vec<Val> = vec![&f.e];
    // A record takes one address: the caller's wallet.
    let caller: soroban_sdk::Vec<Val> = vec![&f.e, ada.into_val(&f.e)];
    let stored: PriceRecord = f.e.invoke_contract(&f.id, &Symbol::new(&f.e, "record_price"), caller);
    assert_eq!(stored.recorded_by, ada);
    // The three readings take nothing.
    let now: PriceNow = f.e.invoke_contract(&f.id, &Symbol::new(&f.e, "price_now"), none.clone());
    assert_eq!(now.price, LIVE_PRICE);
    let records: soroban_sdk::Vec<PriceRecord> =
        f.e.invoke_contract(&f.id, &Symbol::new(&f.e, "records"), none.clone());
    assert_eq!(records, vec![&f.e, stored]);
    let service: Address = f.e.invoke_contract(&f.id, &Symbol::new(&f.e, "price_service"), none);
    assert_eq!(service, f.service.address);
}

#[test]
fn t20_the_changed_stand_ins_answer_what_their_test_says() {
    // Proves the stand-ins of t14 themselves: the refusal there comes from their answers, not from a missing call.
    let e = new_env();
    let changed = changed::ChangedPriceServiceClient::new(&e, &e.register(changed::ChangedPriceService, ()));
    assert_eq!(changed.decimals(), String::from_str(&e, "fourteen"));
    assert_eq!(changed.lastprice(&Asset::Other(symbol_short!("XLM"))), 7);
    let half =
        half_changed::HalfChangedPriceServiceClient::new(&e, &e.register(half_changed::HalfChangedPriceService, ()));
    assert_eq!(half.decimals(), LIVE_DECIMALS);
    assert_eq!(half.lastprice(&Asset::Other(symbol_short!("XLM"))), LIVE_PRICE);
}
