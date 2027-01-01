use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::Path;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::embedding::{EmbedError, Model, Vector};

#[derive(Debug, thiserror::Error)]
pub enum PrecomputedError {
    #[error(transparent)]
    Io(#[from] io::Error),
    #[error(transparent)]
    Format(#[from] serde_json::Error),
    #[error("made by the model {found}, not {expected}")]
    OtherModel { found: String, expected: String },
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Precomputed {
    model: String,
    vectors: HashMap<String, Vector>,
}

impl Precomputed {
    pub async fn embed(id: &str, model: &Model, texts: &[String]) -> Result<Self, EmbedError> {
        let vectors = model.embed(texts).await?;
        if vectors.len() != texts.len() {
            return Err(EmbedError::Incomplete);
        }
        Ok(Self {
            model: id.to_owned(),
            vectors: texts.iter().map(|text| key(text)).zip(vectors).collect(),
        })
    }

    pub fn read(path: &Path, id: &str) -> Result<Self, PrecomputedError> {
        let precomputed: Self = serde_json::from_slice(&fs::read(path)?)?;
        if precomputed.model != id {
            return Err(PrecomputedError::OtherModel {
                found: precomputed.model,
                expected: id.to_owned(),
            });
        }
        Ok(precomputed)
    }

    pub fn write(&self, path: &Path) -> Result<(), PrecomputedError> {
        fs::write(path, serde_json::to_vec(self)?)?;
        Ok(())
    }

    pub fn get(&self, text: &str) -> Option<&[f32]> {
        self.vectors.get(&key(text)).map(Vec::as_slice)
    }

    pub fn len(&self) -> usize {
        self.vectors.len()
    }
}

fn key(text: &str) -> String {
    hex::encode(Sha256::digest(text.as_bytes()))
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::sync::{Arc, Mutex};

    use super::*;
    use crate::embedding::fake::{self, Words};
    use crate::embedding::{Embedder, Thresholds};
    use crate::fixtures::tool;
    use crate::semantic::{self, Index};
    use crate::vocabulary::Vocabulary;

    struct File(PathBuf);

    impl File {
        fn new(name: &str) -> Self {
            let name = format!("precomputed-{}-{name}.json", std::process::id());
            Self(std::env::temp_dir().join(name))
        }
    }

    impl Drop for File {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }

    #[derive(Default)]
    struct Recording(Mutex<Vec<String>>);

    impl Embedder for Recording {
        fn embed(&self, texts: &[String]) -> Result<Vec<Vector>, EmbedError> {
            self.0.lock().unwrap().extend_from_slice(texts);
            Words.embed(texts)
        }

        fn thresholds(&self) -> Thresholds {
            fake::THRESHOLDS
        }
    }

    async fn precomputed(texts: &[String]) -> Precomputed {
        Precomputed::embed("words", &Model::new(Arc::new(Words)), texts)
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn what_is_written_is_read_back() {
        let file = File::new("round-trip");
        let texts = ["a changelog generator".to_owned()];
        precomputed(&texts).await.write(&file.0).unwrap();
        let read = Precomputed::read(&file.0, "words").unwrap();
        assert_eq!(read.len(), 1);
        assert_eq!(
            read.get(&texts[0]),
            Some(Words.embed(&texts).unwrap()[0].as_slice())
        );
        assert_eq!(read.get("something else"), None);
    }

    #[tokio::test]
    async fn vectors_of_another_model_are_refused() {
        let file = File::new("other-model");
        precomputed(&["a".to_owned()]).await.write(&file.0).unwrap();
        assert!(matches!(
            Precomputed::read(&file.0, "another"),
            Err(PrecomputedError::OtherModel { .. })
        ));
    }

    #[test]
    fn a_truncated_or_missing_file_is_an_error() {
        let file = File::new("corrupt");
        assert!(matches!(
            Precomputed::read(&file.0, "words"),
            Err(PrecomputedError::Io(_))
        ));
        fs::write(&file.0, r#"{"model":"words","vectors":{"ab":[0.1,"#).unwrap();
        assert!(matches!(
            Precomputed::read(&file.0, "words"),
            Err(PrecomputedError::Format(_))
        ));
    }

    #[tokio::test]
    async fn the_index_embeds_only_what_was_not_precomputed() {
        let mut tools = vec![tool("knope", "Rust", "MIT", &[], 1)];
        let vocabulary = Vocabulary::of(&tools, &[], &Default::default());
        let known = precomputed(&semantic::texts(&tools, &[], &vocabulary)).await;
        tools.push(tool("git-cliff", "Rust", "MIT", &[], 1));
        let vocabulary = Vocabulary::of(&tools, &[], &Default::default());
        let recording = Arc::new(Recording::default());
        let model = Model::new(recording.clone()).with_precomputed(known);

        let index = Index::build(&model, &tools, &[], &vocabulary, None)
            .await
            .unwrap();

        let embedded = recording.0.lock().unwrap().clone();
        assert_eq!(embedded.len(), 1);
        assert!(embedded[0].starts_with("git-cliff"));
        let query = Words.embed(&["knope".to_owned()]).unwrap().remove(0);
        assert!(index.relevance("knope", &query).contains_key("knope"));
    }
}
