module VerifierTest exposing (suite)

import Expect
import Json.Decode as Decode
import Json.Encode
import Test exposing (Test, describe, test)
import Verifier exposing (Attempt(..), Draft(..), Event(..), Phase(..), Verdict(..))


original : Verifier.Model
original =
    Verifier.initial "hello" "signature"


edit : Event -> Verifier.Model -> Verifier.Model
edit event model =
    Verifier.step event model |> Tuple.first


reply : String -> Event
reply json =
    case Decode.decodeString Decode.value json of
        Ok value ->
            Incoming value

        Err _ ->
            Incoming Json.Encode.null


suite : Test
suite =
    describe "The live result belongs to exactly one draft"
        [ test "the first check needs the engine" <|
            \_ -> original.phase |> Expect.equal Loading
        , test "a failed startup never authenticates the example" <|
            \_ -> (edit (reply """{"kind":"unavailable"}""") original).phase |> Expect.equal Unavailable
        , test "the preset and a manual edit invalidate the old result immediately" <|
            \_ ->
                let
                    checked : Verifier.Model
                    checked =
                        original
                            |> edit (reply """{"kind":"ready"}""")
                            |> edit (reply """{"id":1,"kind":"encoded","data":"hello","bytes":5}""")
                            |> edit (reply """{"id":1,"kind":"verified","bytes":5,"payload":"hello"}""")
                in
                Expect.all
                    [ \m -> m.phase |> Expect.equal (Complete (Verified "hello"))
                    , \m -> (edit (Type "hi") m).phase |> Expect.equal Encoding
                    , \m -> (edit Preset m).phase |> Expect.equal Encoding
                    ]
                    checked
        , test "ignore a stale successful verdict" <|
            \_ ->
                let
                    newest : Verifier.Model
                    newest =
                        original |> edit (reply """{"kind":"ready"}""") |> edit (Type "other")
                in
                edit (reply """{"id":1,"kind":"verified","bytes":5,"payload":"hello"}""") newest
                    |> Expect.equal newest
        , test "raw mode forwards the entire draft, even invalid JSON" <|
            \_ ->
                original
                    |> edit (reply """{"kind":"ready"}""")
                    |> edit Switch
                    |> Verifier.step (Type "{oops")
                    |> Tuple.second
                    |> Expect.equal (Check 3 "{oops")
        , test "reset returns to the original bytes and clears folds" <|
            \_ ->
                let
                    restored : Verifier.Model
                    restored =
                        original |> edit (reply """{"kind":"ready"}""") |> edit (Type "other") |> edit (Fold True) |> edit Reset
                in
                ( restored.draft, restored.folded, restored.phase )
                    |> Expect.equal ( Message "hello", False, Encoding )
        , test "a broken envelope cannot overwrite the previous message draft" <|
            \_ ->
                original
                    |> edit (reply """{"kind":"ready"}""")
                    |> edit (Type "new draft")
                    |> edit Switch
                    |> edit (Type "{oops")
                    |> Verifier.step Switch
                    |> Tuple.second
                    |> Expect.equal (EncodeText 5 "new draft")
        , test "invalid replies fail closed, including missing, null and wrong types" <|
            \_ ->
                let
                    pending : Verifier.Model
                    pending =
                        original |> edit (reply """{"kind":"ready"}""")

                    receive : String -> Phase
                    receive json =
                        (edit (reply json) pending).phase
                in
                [ """{"id":1,"kind":"encoded","bytes":5}"""
                , """{"id":1,"kind":"encoded","bytes":5,"data":null}"""
                , """{"id":1,"kind":"encoded","bytes":5,"data":true}"""
                , """{"id":1,"kind":"unknown"}"""
                , """{"id":1,"kind":"verified","bytes":5,"payload":"unrequested"}"""
                ]
                    |> List.map receive
                    |> Expect.equal (List.repeat 5 Failed)
        , test "folds preserve characters including surrogate pairs" <|
            \_ ->
                Verifier.wrap (String.repeat 31 "a" ++ "🌊x")
                    |> Expect.equal (String.repeat 31 "a" ++ "🌊\u{000D}\nx")
        ]
