// SPDX-License-Identifier: GPL-3.0-or-later
// Synthetic command table and complete callbacks. The optional real image
// is mapped as non-executable data. No process is launched by this test.
#include <windows.h>
#include <cstdint>
#include <cstdarg>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

struct hook_context { uintptr_t retaddr, rcx, rdx, rdi; };
struct TextBuffer {};
struct HookParam
{
  uintptr_t address;
  int type;
  void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *);
};
enum { USING_STRING = 1, NO_CONTEXT = 2 };
static uintptr_t processStartAddress = 0;
static bool host_connected = true, skipping = false;
static struct Settings { bool fastskipignore; } settings{true}, *commonsharedmem = &settings;
bool isPauseKeyPressed() { return skipping; }
static int install = 0, failAt = 0;
static bool NewHook(HookParam &hp, const char *)
{
  return hp.address && hp.text_fun && ++install != failAt;
}
static std::string sent;
namespace Msg
{
  static void record(const char *format, va_list ap)
  {
    char line[512];
    vsnprintf(line, sizeof(line), format, ap);
    sent += line;
    sent += "\n";
  }
  static void Log(const char *format, ...)
  {
    va_list ap;
    va_start(ap, format); record(format, ap); va_end(ap);
  }
  static void Log(UINT, const char *format, ...)
  {
    va_list ap;
    va_start(ap, format); record(format, ap); va_end(ap);
  }
}
#include "../CmvsLog64.h"

static int checks = 0, failures = 0;
static void Check(bool ok, const char *what)
{
  ++checks;
  if (!ok) { ++failures; printf("FAIL %s\n", what); }
}
static bool Has(const char *s) { return sent.find(s) != std::string::npos; }

static void Matcher()
{
  using namespace CmvsLog64;
  // A relocated x64 dispatcher using only the relevant script commands.
  std::vector<unsigned char> image(0x3000);
  View v{image.data(), image.size(), 0, 0x100, (Rva)image.size()};
  const Rva p = 0x200, table = 0x400;
  auto put = [&](Rva a, Rva x) { std::memcpy(image.data() + a, &x, 4); };
  auto call = [&](Rva a, Rva dest) { image[a] = 0xe8; put(a+1, dest-a-5); };
  auto bytes = [&](Rva a, const auto &s) { std::memcpy(image.data() + a, s, sizeof(s)-1); };
  bytes(p, "\x40\x53\x48\x83\xec\x20\x0f\xb7\xc2\x48\x8b\xd9\x3d");
  put(p+13, 0x150);
  bytes(p+17, "\x77\x47\x48\x8d\x0d");
  put(p+22, 0u-p-26);
  bytes(p+26, "\x8b\x94\x81");
  put(p+29, table);
  bytes(p+33, "\x48\x03\xd1\xff\xe2");
  for (Rva n : {1, 2, 3, 4, 5, 10, 11})
  {
    const Rva entry = 0xc00 + 16*n;
    put(table+4*(0x100+n), entry);
    bytes(entry, "\x48\x8b\xcb\x48\x83\xc4\x20\x5b\xe9");
    put(entry+9, 0x1000+0x100*n-entry-13);
  }
  bytes(0x1106, "\x48\x63\x91\x98\x41\x01\x00\x48\x8b\x81\x90\x41\x01\x00\x48\x8b\xd9\x48\x63\x4c\x02\xfc\x83\xf9\x0c");
  bytes(0x1404, "\x48\x63\x91\x98\x41\x01\x00\x48\x8b\x81\x90\x41\x01\x00\x4c\x63\x44\x02\xfc\x41\x83\xf8\x0c");
  call(0x1236, 0x2000); call(0x1344, 0x2100); call(0x153b, 0x2200);
  bytes(0x2011, "\x89\x51\x08\x41\x8b\xc1\x44\x89\x41\x0c");
  bytes(0x2104, "\x89\x51\x10\x44\x89\x41\x14\x44\x89\x49\x18\x89\x91\x9c\x00\x00\x00\x44\x89\x81\xa0\x00\x00\x00\x89\x41\x1c");
  bytes(0x2204, "\x89\x51\x20");
  for (Rva f : {0x1a00, 0x1b00})
  {
    bytes(f+0x1b, "\x48\x63\x7c\x02\xfc\x8b\x54\x02\xf8");
    call(f+0x24, 0x2300);
    bytes(f+0x29, "\x83\xff\x0c\x7d\x28\x48\x8b\x8c\xfb\x20\x10\x00\x00\x48\x85\xc9\x74\x1b\x45\x33\xc0\x48\x8b\xd0");
    call(f+0x41, f == 0x1a00 ? 0x2400 : 0x2500);
  }
  Sites s{};
  Check(Find(v, s) && s.draw==0x2500 && s.caller==0x1b46 && s.release==0x1100 && s.clear==0x1400, "paired commands");
  for (Rva at : {0x200, 0x216, 0x219, 0xc18, 0xc48, 0x1106, 0x1407, 0x2013, 0x2110, 0x2206, 0x1a1d, 0x1b2b, 0x1b41})
  {
    image[at] ^= 1;
    Check(!Find(v,s) && !s.draw, "incomplete layout or role signature");
    image[at] ^= 1;
  }
  put(table+4, 0xc10);
  Check(!Find(v, s), "shared release");
  put(table+4, 0);
  put(table+4*0x104, 0xfffffff0);
  Check(!Find(v, s), "out-of-range clear");
  put(table+4*0x104, 0xc40);
  v.hi = table + 4*0x10b;
  Check(!Find(v, s), "truncated table");
  v.hi = (Rva)v.size;
  call(0x1a41, 0x2500);
  Check(!Find(v, s), "same typed and immediate function");
  call(0x1a41, 0x2400);
  std::memcpy(image.data()+0x300, image.data()+p, 38);
  put(0x300+22, 0u-0x300-26);
  Check(!Find(v, s), "ambiguous dispatchers");
}

static void Rows()
{
  using namespace CmvsMessage;
  using namespace CmvsLog64;
  CanvasW = 1280; CanvasH = 720;
  History = {0,1280,720,592,620,25,30,35,104,6,2};
  DrawSite = 0x2500; ReturnSite = 0x1b46;
  for (int i=1; i<=3; ++i)
  {
    failAt = i; install = 0;
    Check(!Observe(0x1100,0x1400), "all three observers must be installed");
  }
  failAt = 0; install = 0;
  Check(Observe(0x1100,0x1400) && install==3, "complete observer set");
  unsigned char object[256]{};
  CmvsLog::Area area{0,0,592,0,620,720,25};
  long pen[2]={592,557};
  auto draw = [&](const std::string &line, uintptr_t caller = 0x1b46, uintptr_t index = 0) {
    sent.clear();
    std::memcpy(object+8,&area,sizeof(area));
    std::memcpy(object+0x9c,pen,sizeof(pen));
    hook_context c{caller,(uintptr_t)object,(uintptr_t)line.c_str(),index};
    const auto before = line;
    Draw(&c,nullptr,nullptr,nullptr);
    Check(before==line && c.rcx==(uintptr_t)object && c.rdi==index && c.retaddr==caller, "object and original bytes intact");
    if (c.rdx==(uintptr_t)line.c_str()) return false;
    const std::string blanks((const char *)c.rdx);
    Check(blanks.size()==line.size() && blanks.substr(0,2)=="\x81\x40", "only pass equal-size blanks to this draw");
    return true;
  };
  const std::string one="\x82\xa0\x82\xa2";
  Check(!draw(one) && sent.empty(), "off by default");
  LogMode=1;
  Check(!draw(one) && !Has("hidden=1"), "reader not ready");
  ClearHistory(true);
  LogMode=2;
  host_connected=false;
  Check(!draw(one) && sent.empty(), "detached");
  host_connected=true;
  skipping=true;
  Check(!draw(one) && sent.empty(), "skip override");
  skipping=false;
  Check(!draw(one,0x1a46) && sent.empty(), "typed body");
  Check(!draw(one,0x1b46,1) && sent.empty(), "another object");
  area.width=618;
  Check(!draw(one) && sent.empty(), "unmeasured layout");
  area.width=620;
  ++pen[1];
  Check(!draw(one) && sent.empty(), "other pen");
  --pen[1];
  Check(!draw(one+"\\r") && !Has("hidden=1"), "unknown control");
  Check(!draw("\x82") && !Has("hidden=1"), "truncated character");
  ClearHistory(true);
  Check(draw(one) && Has("ev=open") && Has("role=log id=315 x=592 y=557 size=25 canvas=1280x720 hidden=1"), "one line");
  std::string wrapped;
  for (int i=0; i<25; ++i) wrapped+="\x82\xa0";
  pen[1]=555;
  Check(draw(wrapped) && Has("ev=gone id=315") && Has("id=315 x=592 y=555") && Has("id=316 x=592 y=585"), "two lines replace one");
  Check(!draw(wrapped+wrapped+wrapped) && Has("gone id=316") && !Has("hidden=1"), "too tall stays native");
  Check(draw(wrapped), "redraw");
  std::vector<unsigned char> vm(0x141a0);
  int index=1, cursor=4;
  uintptr_t stack=(uintptr_t)&index;
  std::memcpy(vm.data()+0x14190,&stack,sizeof(stack));
  std::memcpy(vm.data()+0x14198,&cursor,sizeof(cursor));
  hook_context command{0,(uintptr_t)vm.data(),0,0};
  sent.clear();
  Page(&command,true);
  Check(sent.empty() && LogOpen, "ignore release of another object");
  index=0;
  Page(&command,false);
  Check(LogOpen && Has("gone id=315") && Has("gone id=316") && !Has("ev=close"), "scroll clears both rows without closing");
  Check(draw(wrapped), "page redraw");
  LogMode=0;
  Check(!draw(wrapped) && !Has("hidden=1"), "opt out");
  Page(&command,true);
  Check(!LogOpen && Has("ev=close") && Has("gone id=316"), "closing after opt out");
}

int wmain(int argc, wchar_t **argv)
{
  Matcher();
  Rows();
  if (argc==2)
  {
    HANDLE file=CreateFileW(argv[1],GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,0,nullptr);
    HANDLE map=file==INVALID_HANDLE_VALUE ? nullptr : CreateFileMappingW(file,nullptr,PAGE_READONLY|SEC_IMAGE_NO_EXECUTE,0,0,nullptr);
    void *image=map ? MapViewOfFile(map,FILE_MAP_READ,0,0,0) : nullptr;
    CmvsLog64::Sites s{};
    Check(image && CmvsLog64::Locate((uintptr_t)image,s), "measured CMVS x64 sample");
    if (image) UnmapViewOfFile(image);
    if (map) CloseHandle(map);
    if (file!=INVALID_HANDLE_VALUE) CloseHandle(file);
  }
  printf("CMVS x64 history: %d checks, %d failed\n",checks,failures);
  return failures ? 1 : 0;
}
