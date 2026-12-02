// SPDX-License-Identifier: GPL-3.0-or-later
// Count D3D11 work in the real draw hooks without a window, a driver, or a game.
#include "../GpuHide.cpp"

namespace {
int Gets, Draws;
UINT ActualCount, ActualStart;
INT ActualBase;
D3D11_PRIMITIVE_TOPOLOGY Topology = D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST;
void *BufferVtable[3];
void *FakeBuffer = BufferVtable;

ULONG STDMETHODCALLTYPE ReleaseBuffer(ID3D11Buffer *) { return 1; }
void STDMETHODCALLTYPE GetInputLayout(ID3D11DeviceContext *, ID3D11InputLayout **layout) { ++Gets; *layout = nullptr; }
void STDMETHODCALLTYPE GetVertices(ID3D11DeviceContext *, UINT, UINT, ID3D11Buffer **buffer, UINT *stride, UINT *offset) {
 ++Gets; *buffer = reinterpret_cast<ID3D11Buffer *>(&FakeBuffer); *stride = 16; *offset = 0;
}
void STDMETHODCALLTYPE GetIndices(ID3D11DeviceContext *, ID3D11Buffer **buffer, DXGI_FORMAT *format, UINT *offset) {
 ++Gets; *buffer = nullptr; *format = DXGI_FORMAT_R16_UINT; *offset = 0;
}
void STDMETHODCALLTYPE GetTopology(ID3D11DeviceContext *, D3D11_PRIMITIVE_TOPOLOGY *topology) { ++Gets; *topology = Topology; }
void STDMETHODCALLTYPE GetTexture(ID3D11DeviceContext *, UINT, UINT, ID3D11ShaderResourceView **view) { ++Gets; *view = nullptr; }
void STDMETHODCALLTYPE GetTarget(ID3D11DeviceContext *, UINT, ID3D11RenderTargetView **view, ID3D11DepthStencilView **) { ++Gets; *view = nullptr; }
void STDMETHODCALLTYPE GetViewport(ID3D11DeviceContext *, UINT *count, D3D11_VIEWPORT *) { ++Gets; *count = 0; }
void STDMETHODCALLTYPE DrawOriginal(ID3D11DeviceContext *, UINT count, UINT start) {
 ++Draws; ActualCount = count; ActualStart = start;
}
void STDMETHODCALLTYPE DrawIndexedOriginal(ID3D11DeviceContext *context, UINT count, UINT start, INT base) {
 DrawOriginal(context, count, start); ActualBase = base;
}

bool CheckDraws(ID3D11DeviceContext *context, const char *scenario, UINT count, bool indexed, int maxGets) {
 const int draws = 10000;
 Gets = Draws = 0; ActualBase = 0;
 for (int i = 0; i < draws; ++i) {
  if (indexed) { CurOrig = reinterpret_cast<void *>(DrawIndexedOriginal); HDrawIndexed11(context, count, 13, -2); }
  else { CurOrig = reinterpret_cast<void *>(DrawOriginal); HDraw11(context, count, 13); }
 }
 const bool ok = Draws == draws && ActualCount == count && ActualStart == 13 && ActualBase == (indexed ? -2 : 0) && Gets <= draws * maxGets;
 printf("%s %s: %d original draws, %d pipeline reads (limit %d)\n", ok ? "PASS" : "FAIL", scenario, Draws, Gets, draws * maxGets);
 return ok;
}
}

int main() {
 // ID3D11DeviceContext getter slots from the Windows SDK's ID3D11DeviceContextVtbl.
 void *vtable[96] = {};
 vtable[73] = reinterpret_cast<void *>(GetTexture);
 vtable[78] = reinterpret_cast<void *>(GetInputLayout);
 vtable[79] = reinterpret_cast<void *>(GetVertices);
 vtable[80] = reinterpret_cast<void *>(GetIndices);
 vtable[83] = reinterpret_cast<void *>(GetTopology);
 vtable[89] = reinterpret_cast<void *>(GetTarget);
 vtable[95] = reinterpret_cast<void *>(GetViewport);
 BufferVtable[2] = reinterpret_cast<void *>(ReleaseBuffer);
 void *fakeContext = vtable;
 auto *context = reinterpret_cast<ID3D11DeviceContext *>(&fakeContext);
 InitializeCriticalSection(&Lock);
 bool ok = CheckDraws(context, "one triangle", 3, false, 0);
 ok &= CheckDraws(context, "indexed static geometry without a buffer shadow", 600, true, 3);
 ok &= CheckDraws(context, "static geometry without a buffer shadow", 600, false, 2);
 Topology = D3D11_PRIMITIVE_TOPOLOGY_LINELIST;
 ok &= CheckDraws(context, "lines", 600, false, 1);
 Topology = D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST;
 Buffers[&FakeBuffer].data.resize(16 * 6);
 ok &= CheckDraws(context, "untextured dynamic quad", 6, false, 3);
 DeleteCriticalSection(&Lock);
 return ok ? 0 : 1;
}
