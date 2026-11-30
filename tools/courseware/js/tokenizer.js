/**
 * 代码高亮分词：只做词法着色，不做语法分析。
 * 输出 [{text, type}]，type ∈ keyword | string | comment | func | plain | space
 */
const CW_KEYWORDS = {
  python: /\b(?:and|as|assert|break|class|continue|def|del|elif|else|except|False|finally|for|from|global|if|import|in|is|lambda|None|nonlocal|not|or|pass|raise|return|True|try|while|with|yield)\b/,
  cpp:    /\b(?:auto|bool|break|case|catch|char|class|const|continue|default|delete|do|double|else|enum|false|float|for|friend|if|inline|int|long|new|nullptr|private|public|return|short|signed|sizeof|static|std|string|struct|switch|template|this|throw|true|try|typedef|unsigned|using|virtual|void|while)\b/
};

/** Python / C++ 内建函数与常用标识符（着色为 func） */
const CW_BUILTINS = {
  python: /\b(?:print|input|range|len|int|str|float|list|dict|set|tuple|abs|max|min|sum|sorted|enumerate|zip|type|round|open|append)\b/,
  cpp:    /\b(?:printf|scanf|vector|map|size|push_back|length|substr)\b/
};

function cwTokenize(code, lang) {
  const lines = String(code).split('\n');
  const out = [];
  lines.forEach((line, i) => {
    if (i > 0) out.push({ text: '\n', type: 'space' });
    out.push(...cwTokenizeLine(line, lang));
  });
  return out;
}

function cwTokenizeLine(line, lang) {
  // 1) 先切出注释（Python 用 #，C++ 用 //）
  const marker = lang === 'cpp' ? '//' : '#';
  let ci = -1;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === marker[0] && (marker.length === 1 || line[i + 1] === marker[1])) { ci = i; break; }
  }
  const codePart = ci >= 0 ? line.slice(0, ci) : line;
  const commentPart = ci >= 0 ? line.slice(ci) : '';

  // 2) 代码部分按 字符串 / 标识符 / 空白 / 其他 切
  const tokens = [];
  const re = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([A-Za-z_]\w*)|(\s+)|([^\s])/g;
  let m;
  while ((m = re.exec(codePart)) !== null) {
    if (m[1]) { tokens.push({ text: m[1], type: 'string' }); continue; }
    if (m[2]) {
      const w = m[2];
      const isFunc = codePart[re.lastIndex] === '(';
      if (CW_KEYWORDS[lang] && CW_KEYWORDS[lang].test(w))      tokens.push({ text: w, type: 'keyword' });
      else if (isFunc)                                          tokens.push({ text: w, type: 'func' });
      else if (CW_BUILTINS[lang] && CW_BUILTINS[lang].test(w))  tokens.push({ text: w, type: 'func' });
      else                                                      tokens.push({ text: w, type: 'plain' });
      continue;
    }
    if (m[3]) { tokens.push({ text: m[3], type: 'space' }); continue; }
    tokens.push({ text: m[4], type: 'plain' });
  }

  // 3) 注释放最后（它在行尾）
  if (commentPart) tokens.push({ text: commentPart, type: 'comment' });
  return tokens;
}
