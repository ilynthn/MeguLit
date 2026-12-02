// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// One sample per registered-range ReadFile on the replay thread. Only the
// private test DLL implements the probe; the shipping DLL uses the OS locks.
struct ReadLockSample {
 unsigned lookups, underScanGate, scanWaits, rangeWaits;
 LONGLONG waitTicks;
};
using TakeReadLockSample = void (__cdecl *)(ReadLockSample *);

#ifdef MEGULIT_FONTDOT_LOCK_TEST
#include <atomic>
static thread_local ReadLockSample sample;
static thread_local bool measuring, scannerThread;
static std::atomic<bool> scanGateHeld{false};

extern "C" __declspec(dllexport) void __cdecl FontDotTakeReadLockSample(ReadLockSample *out) {
 *out = sample;
 sample = {};
 measuring = true;
}

template<class Lock> static void TimedWait(unsigned &count, Lock acquire) {
 LARGE_INTEGER from, to;
 QueryPerformanceCounter(&from);
 acquire();
 QueryPerformanceCounter(&to);
 ++count;
 sample.waitTicks += to.QuadPart - from.QuadPart;
}

class ScanMutex {
 std::mutex lock_;
public:
 void lock() {
  if (!measuring) lock_.lock();
  else if (!lock_.try_lock()) {
   if (scanGateHeld.load()) ++sample.underScanGate;
   TimedWait(sample.scanWaits, [&]{lock_.lock();});
  }
  if (scannerThread) scanGateHeld.store(true);
 }
 void unlock() {
  if (scannerThread) scanGateHeld.store(false);
  lock_.unlock();
 }
};

static void AcquireRangeShared(PSRWLOCK lock) {
 if (!measuring) { AcquireSRWLockShared(lock); return; }
 ++sample.lookups;
 if (scanGateHeld.load()) ++sample.underScanGate;
 if (!TryAcquireSRWLockShared(lock)) TimedWait(sample.rangeWaits, [&]{AcquireSRWLockShared(lock);});
}
#endif
