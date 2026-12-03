// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once

// Called from the existing uGUI text setter, before Utage ends the page and
// records it as read. The message window owns both the page and its read ink.
namespace UtageRead
{
  static void *(*imageOf)(void *), *(*typeOf)(void *), *(*typeObject)(void *);
  static void *(*findClass)(void *, const char *, const char *);
  static void *(*field)(void *, const char *), *(*boxedField)(void *, void *);

  static void Bind(HMODULE module)
  {
    using Il2cppDraw::Get;
    Get(module, "il2cpp_class_get_image", imageOf);
    Get(module, "il2cpp_class_from_name", findClass);
    Get(module, "il2cpp_class_get_type", typeOf);
    Get(module, "il2cpp_type_get_object", typeObject);
    Get(module, "il2cpp_class_get_field_from_name", field);
    Get(module, "il2cpp_field_get_value_object", boxedField);
  }

  static void *Field(void *klass, void *window, const char *name, const char *valueType)
  {
    void *f = field(klass, name);
    void *box = f ? boxedField(f, window) : nullptr;
    if (!box || strcmp(Il2cppDraw::A.class_get_name(Il2cppUiHide::A.class_of(box)), valueType) != 0) return nullptr;
    return Il2cppUiHide::A.unbox(box);
  }

  static int ReadInk(void *klass, void *window)
  {
    if (!field || !boxedField) return -1;
    auto mode = static_cast<const int *>(Field(klass, window, "readColorMode", "ReadColorMode"));
    if (!mode || (*mode != 1 && *mode != 2)) return -1;
    auto rgb = static_cast<const float *>(Field(klass, window, "readColor", "Color"));
    if (!rgb) return -1;
    int ink = 0;
    for (int i = 0; i < 3; ++i) {
      if (!(0.f <= rgb[i] && rgb[i] <= 1.f)) return -1;
      ink = (ink << 8) | int(rgb[i] * 255.f + .5f);
    }
    return ink;
  }

  static void Observe(void *component, const wchar_t *text, size_t size)
  {
    using namespace Il2cppUiHide;
    if (!Il2cppDraw::Ready || !component || size > 4000 || !A.unbox ||
        !imageOf || !findClass || !typeOf || !typeObject) return;
    // Use the body component's own assembly. Names and backlog items also call
    // UI.Text.set_text, but they are never the message window's get_Text().
    void *klass = A.class_of(component);
    while (klass) {
      if (strcmp(Il2cppDraw::A.class_get_name(klass), "UguiNovelText") == 0 &&
          strcmp(Il2cppDraw::A.class_get_namespace(klass), "Utage") == 0) break;
      klass = A.parent(klass);
    }
    if (!klass) return;
    void *windowClass = findClass(imageOf(klass), "Utage", "AdvUguiMessageWindow");
    void *type = windowClass ? typeOf(windowClass) : nullptr;
    void *windowType = type ? typeObject(type) : nullptr;
    if (!windowType) return;
    bool inactive = false;
    void *args[] = {windowType, &inactive};
    void *window = Call(Call(component, "get_gameObject"), "GetComponentInParent", args, 2);
    if (Call(window, "get_Text") != component) return;
    void *page = Call(Call(window, "get_Engine"), "get_Page");
    void *boxed = Call(page, "CheckReadPage");
    auto flag = boxed ? static_cast<const bool *>(A.unbox(boxed)) : nullptr;
    int read = flag && size ? (*flag ? 1 : 0) : -1;
    int ink = read == 1 ? ReadInk(windowClass, window) : -1;
    // LunaHost can add a row break when it flushes this same setter.
    uint32_t token = 2166136261u;
    while (size && (text[size - 1] == L'\r' || text[size - 1] == L'\n')) --size;
    for (size_t i = 0; i < size; ++i)
      if (text[i] != L'\r') token = (token ^ text[i]) * 16777619u;
    Msg::Log("ToMe_UTAGE_READ %u %d %d", token, read, ink);
  }
}
