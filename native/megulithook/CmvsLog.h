// SPDX-License-Identifier: GPL-3.0-or-later
// CMVS script history. The same text object is used for unrelated menus, so
// neither its number nor the system command alone identifies a history row.
#pragma once
#include "CmvsMessageSig.h"

namespace CmvsLog
{
  enum { MaxSlots = 12, MaxLines = 3, MaxColumns = 64 };
  struct Layout
  {
    int object, width, height, left, extent;
    int size, pitch, top, stride, slots, shortOffset;
    bool Valid() const
    {
      return object >= 0 && object < 12 && width >= 320 && width <= 8192 && height >= 240 && height <= 8192 &&
        left >= 0 && extent >= size && left + extent <= width && size >= 8 && size <= 96 &&
        extent / size <= MaxColumns && pitch >= size && pitch <= 2 * size && stride >= pitch &&
        slots >= 1 && slots <= MaxSlots && top >= 0 && shortOffset >= 0 && shortOffset < size &&
        top + (slots - 1) * stride + shortOffset + size <= height;
    }
  };
  inline bool Values(const char *s, int *items, int count)
  {
    for (int i = 0; i < count; i++)
    {
      if (*s < '0' || *s > '9') return false;
      int value = 0;
      do {
        value = value * 10 + *s++ - '0';
        if (value > 8192) return false;
      } while (*s >= '0' && *s <= '9');
      items[i] = value;
      if (i + 1 != count && *s++ != ',') return false;
    }
    return !*s;
  }
  inline bool Table(char *line, Layout &out)
  {
    if (std::strncmp(line, "#table cmvs ", 12)) return false;
    int object = -1, rect[4]{}, grid[6]{};
    bool haveRect = false, haveGrid = false;
    for (char *field = std::strtok(line + 12, " "); field; field = std::strtok(nullptr, " "))
    {
      if (!std::strncmp(field, "logObject=", 10))
      {
        if (object >= 0 || !Values(field + 10, &object, 1)) return false;
      }
      else if (!std::strncmp(field, "logRect=", 8))
      {
        if (haveRect || !Values(field + 8, rect, 4)) return false;
        haveRect = true;
      }
      else if (!std::strncmp(field, "logGrid=", 8))
      {
        if (haveGrid || !Values(field + 8, grid, 6)) return false;
        haveGrid = true;
      }
    }
    out = {object, rect[0], rect[1], rect[2], rect[3], grid[0], grid[1], grid[2], grid[3], grid[4], grid[5]};
    return haveRect && haveGrid && out.Valid();
  }

  // Both script commands must have distinct, unshared dispatch sites. An
  // unknown clear or release would strand the old page over the next scene.
  inline std::uint32_t Command(const CmvsMessageSig::View &v, const CmvsMessageSig::Map &map, unsigned index)
  {
    if (!map.ok || !v.image || !v.lo || v.hi > v.size || index >= map.count || map.count > CmvsMessageSig::MaxHandlers ||
        (std::uint64_t)map.table + map.count * 4 > v.size) return 0;
    const auto entry = v.Word(map.table + index * 4);
    if (entry < v.base) return 0;
    const auto site = entry - v.base;
    if (!v.InCode(site) || site + 10ULL > v.hi || !v.InCode(v.CallAt(site)) ||
        std::memcmp(v.image + site + 5, "\x5b\x5d\xc2\x04\x00", 5)) return 0;
    for (unsigned i = 0; i < map.count; i++)
      if (i != index && v.Word(map.table + i * 4) == entry) return 0;
    return site;
  }

  // Object fields used by commands 0x2102, 0x2103 and 0x2105, then the pen
  // from 0x210c. Slots have the same distance even when a label wraps.
  struct Area { long x, y, left, top, width, height, size; };
  struct Entry
  {
    int slot, count;
    char line[MaxLines][2 * MaxColumns + 1];
  };
  inline int Slot(const Layout &l, const Area &a, long x, long y)
  {
    if (!l.Valid() || a.x || a.y || a.left != l.left || a.top || a.width != l.extent ||
        a.height != l.height || a.size != l.size || x != l.left || y < l.top || y > l.height - l.size)
      return -1;
    int slot = (y - l.top) / l.stride, inset = (y - l.top) % l.stride;
    return slot < l.slots && (inset == 0 || inset == l.shortOffset) ? slot : -1;
  }

  // This path was measured for full-width CP932 text. Leave the whole entry
  // with the engine if any code, ruby or clipping would make the cells differ.
  inline bool Wrap(const Layout &l, int slot, long y, const char *text, Entry &out)
  {
    if (!l.Valid() || slot < 0 || slot >= l.slots || !text || !*text) return false;
    out = {};
    out.slot = slot;
    int column = 0, row = 0;
    const int columns = l.extent / l.size;
    for (auto s = (const unsigned char *)text; *s; s += 2)
    {
      if (!((*s >= 0x81 && *s <= 0x9f) || (*s >= 0xe0 && *s <= 0xef)) ||
          s[1] < 0x40 || s[1] > 0xfc || s[1] == 0x7f) return false;
      if (column == columns) { row++; column = 0; }
      if (row >= MaxLines || y + row * l.pitch + l.size > l.height ||
          y + row * l.pitch + l.size > l.top + (slot + 1) * l.stride) return false;
      std::memcpy(out.line[row] + 2 * column++, s, 2);
    }
    out.count = row + 1;
    return y == l.top + slot * l.stride + (row == 0 ? l.shortOffset : 0);
  }
}
