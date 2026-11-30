// SPDX-License-Identifier: GPL-3.0-or-later
use std::io::{Read, Result};

/// One byte field from the JS archive provider, preceded by its little-endian size.
pub fn read(input: &mut impl Read) -> Result<Vec<u8>> {
    let mut size = [0; 4];
    input.read_exact(&mut size)?;
    let mut data = vec![0; u32::from_le_bytes(size) as usize];
    input.read_exact(&mut data)?;
    Ok(data)
}
