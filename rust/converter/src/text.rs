/// Removes repeated spaces and characters that cannot be seen.
pub fn clean(text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    for word in text.split(|letter: char| letter.is_whitespace() || letter.is_control()) {
        if word.is_empty() {
            continue;
        }
        if !result.is_empty() {
            result.push(' ');
        }
        result.push_str(word);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::clean;

    #[test]
    fn removes_what_a_person_does_not_see() {
        assert_eq!(
            clean("  Rua\t da  Bahia\u{a0}1200 \r\n"),
            "Rua da Bahia 1200"
        );
        assert_eq!(clean("\u{0}"), "");
    }
}
