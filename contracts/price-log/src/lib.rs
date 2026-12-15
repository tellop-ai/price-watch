//! Price log: a public record of XLM's price in US dollars.
//!
//! The price comes from a price service: another team's contract that is
//! already on Stellar's test network. This contract learns that service's
//! address from the one value it is published with, and describes the two
//! calls it makes there with a `#[contractclient]` trait (`PriceService`).
//!
//! Anyone records the price now. The contract keeps the last 30 records, each
//! with the price, the time and the wallet that recorded it, for anyone to
//! read. It holds no money and has no owner. The price is a test-network
//! price for learning, never for trading.
//!
//! The price is the service's last one, however old it is: this contract has
//! no rule on a price's age. Each record keeps the service's own time for its
//! price beside the network's time of the record, so anyone can see how old
//! the price was when it was recorded.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, symbol_short, Address, Env, Executable, Symbol,
    Vec,
};

#[cfg(test)]
mod test;

/// The price service's own short name for what this contract asks the price of.
const PRICED_ASSET: Symbol = symbol_short!("XLM");
/// How many records are kept: one more removes the oldest.
const MOST_RECORDS: u32 = 30;
/// The most decimals a price is taken with. A price here is a whole number of
/// at most 39 digits, so one with more decimals than this could never reach 1.
const MOST_DECIMALS: u32 = 38;
/// One day of ledgers, at five seconds each.
const DAY_IN_LEDGERS: u32 = 17_280;
/// How long the contract and its records stay alive after a record: 30 days.
const KEEP_ALIVE_FOR: u32 = 30 * DAY_IN_LEDGERS;
/// A record tops that lifetime up once 29 days or fewer are left.
const KEEP_ALIVE_BELOW: u32 = KEEP_ALIVE_FOR - DAY_IN_LEDGERS;

/// How the price service names what it prices: a contract on Stellar, or a
/// short name such as `XLM`. Written exactly as the service has it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    /// An asset on Stellar, named by its contract.
    Stellar(Address),
    /// Anything else, named by a short name: this contract asks for `XLM`.
    Other(Symbol),
}

/// One price as the price service answers it. Written exactly as the service has it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    /// The price as a whole number: divide by 10 to the power of the service's decimals.
    pub price: i128,
    /// When the service set this price, in seconds since 1970 (UTC).
    pub timestamp: u64,
}

/// The price service: only the two calls this contract makes, each with
/// exactly the service's own name and inputs.
#[contractclient(name = "PriceServiceClient")]
pub trait PriceService {
    /// How many decimals the service's prices have.
    fn decimals(e: Env) -> u32;
    /// The last price of `asset` in US dollars, or nothing when the service has none.
    fn lastprice(e: Env, asset: Asset) -> Option<PriceData>;
}

/// Every refusal of this contract's own, numbered from 900 so that none reads
/// as another contract's.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// The price service did not answer with a price: nothing is at its address, the address is not a
    /// contract's, it failed, it lacks a call this contract makes, or it answered something that is not a price.
    ServiceDidNotAnswer = 900,
    /// The price service has no price for XLM right now.
    NoPrice = 901,
    /// The price service answered a price of zero or less.
    PriceNotPositive = 902,
}

// Each key carries the app's own word. Both live in the contract's own record
// (instance storage), so the contract and its records share one lifetime.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    PriceService,
    PriceRecords,
}

/// XLM's price now, as the price service gives it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceNow {
    /// The price in US dollars as a whole number: divide by 10 to the power of `decimals`.
    pub price: i128,
    /// How many decimals `price` has.
    pub decimals: u32,
    /// When the price service set this price, in seconds since 1970 (UTC).
    pub priced_at: u64,
}

/// One stored record: a price, and who recorded it when.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceRecord {
    /// The price in US dollars as a whole number: divide by 10 to the power of `decimals`.
    pub price: i128,
    /// How many decimals `price` has.
    pub decimals: u32,
    /// When the price service set this price, in seconds since 1970 (UTC).
    pub priced_at: u64,
    /// When it was recorded here, in seconds since 1970 (UTC): the network's own time.
    pub recorded_at: u64,
    /// The wallet that recorded it.
    pub recorded_by: Address,
}

#[contract]
pub struct PriceLog;

#[contractimpl]
impl PriceLog {
    /// Runs once, when the contract is published: stores the price service's address, the one publish value.
    pub fn __constructor(e: &Env, price_service: Address) {
        e.storage().instance().set(&DataKey::PriceService, &price_service);
        keep_alive(e);
    }

    /// Anyone, signing this call: asks the price service for XLM's price now and stores it with the time and the caller. The last 30 records are kept.
    pub fn record_price(e: &Env, caller: Address) -> Result<PriceRecord, Error> {
        caller.require_auth();
        let now = ask_price_service(e)?;
        let record = PriceRecord {
            price: now.price,
            decimals: now.decimals,
            priced_at: now.priced_at,
            recorded_at: e.ledger().timestamp(),
            recorded_by: caller,
        };
        let mut records = Self::records(e);
        records.push_back(record.clone());
        if records.len() > MOST_RECORDS {
            records.pop_front();
        }
        e.storage().instance().set(&DataKey::PriceRecords, &records);
        keep_alive(e);
        Ok(record)
    }

    /// Anyone: XLM's price now, which is the price service's last price, however old. Nothing is stored.
    pub fn price_now(e: &Env) -> Result<PriceNow, Error> {
        ask_price_service(e)
    }

    /// Anyone: the stored records, oldest first, at most 30.
    pub fn records(e: &Env) -> Vec<PriceRecord> {
        e.storage().instance().get(&DataKey::PriceRecords).unwrap_or_else(|| Vec::new(e))
    }

    /// Anyone: the address of the price service that this contract asks.
    pub fn price_service(e: &Env) -> Address {
        e.storage().instance().get(&DataKey::PriceService).unwrap()
    }
}

/// Asks the price service for XLM's last price and its decimals.
///
/// Whatever is wrong with the service is this contract's own refusal
/// (`ServiceDidNotAnswer`), so a page can say it in words: no contract at the
/// address, a wallet's address, a call that fails or is missing, an answer
/// that is no price record, or more decimals than a price can have.
///
/// One case has no number. A price record whose fields are not exactly
/// `PriceData`'s (one more, or one under another name) stops the whole call,
/// because the answer cannot be read at all. A page shows that as an answer it
/// did not expect.
///
/// The price's own time is passed on as it comes, with no rule on its age.
fn ask_price_service(e: &Env) -> Result<PriceNow, Error> {
    let address = PriceLog::price_service(e);
    // Only a contract has calls. Asking a wallet's address would stop this call with no number.
    if !matches!(address.executable(), Some(Executable::Wasm(_))) {
        return Err(Error::ServiceDidNotAnswer);
    }
    let service = PriceServiceClient::new(e, &address);
    let Ok(Ok(decimals)) = service.try_decimals() else {
        return Err(Error::ServiceDidNotAnswer);
    };
    if decimals > MOST_DECIMALS {
        return Err(Error::ServiceDidNotAnswer);
    }
    let Ok(Ok(last)) = service.try_lastprice(&Asset::Other(PRICED_ASSET)) else {
        return Err(Error::ServiceDidNotAnswer);
    };
    let Some(last) = last else {
        return Err(Error::NoPrice);
    };
    if last.price <= 0 {
        return Err(Error::PriceNotPositive);
    }
    Ok(PriceNow { price: last.price, decimals, priced_at: last.timestamp })
}

/// Tops up the lifetime of the contract and its records to 30 days.
fn keep_alive(e: &Env) {
    e.storage().instance().extend_ttl(KEEP_ALIVE_BELOW, KEEP_ALIVE_FOR);
}
